import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AiServiceError,
  DEFAULT_HF_BASE_URL,
  DEFAULT_HF_MODEL,
  createAiKnowledgeEmbedding,
  generateAiConversationReply,
  getAiFallbackConfig,
  getHuggingFaceConfig,
} from '../src/server/aiConversation.js';
import {
  huggingFaceModelChain,
  requestHuggingFaceReply,
} from '../src/server/huggingFaceProvider.js';
import { resolveSupabaseSettings } from '../src/server/supabaseEnv.js';

const HF_TEST_CONFIG = {
  provider: 'huggingface',
  apiKey: 'hf_server_only_test_token',
  baseUrl: 'https://router.example.test',
  model: 'meta-llama/Llama-3.3-70B-Instruct',
  fallbackModels: [],
  embeddingModel: '',
};

function chatResponse(text, model = 'meta-llama/Llama-3.3-70B-Instruct') {
  return new Response(JSON.stringify({ model, choices: [{ message: { role: 'assistant', content: text } }] }));
}

test('Hugging Face config accepts every registered token name and validates the model', () => {
  for (const name of ['HUGGING_FACE_TOKEN', 'Hugging_Face_Token', 'HF_TOKEN', 'HUGGINGFACE_API_KEY', 'HF_API_KEY']) {
    const config = getHuggingFaceConfig({ [name]: '  token-value  ' });
    assert.equal(config.provider, 'huggingface');
    assert.equal(config.apiKey, 'token-value');
    assert.equal(config.model, DEFAULT_HF_MODEL);
    assert.equal(config.baseUrl, DEFAULT_HF_BASE_URL);
  }

  assert.throws(
    () => getHuggingFaceConfig({}),
    (error) => error instanceof AiServiceError && error.code === 'AI_PROVIDER_NOT_CONFIGURED',
  );
  assert.throws(
    () => getHuggingFaceConfig({ HUGGING_FACE_TOKEN: 't', HF_MODEL: '../../etc/passwd' }),
    /model name is not valid/,
  );
  assert.throws(
    () => getHuggingFaceConfig({ HUGGING_FACE_TOKEN: 't', HF_BASE_URL: 'ftp://example.test' }),
    /not a valid URL/,
  );

  const configured = getHuggingFaceConfig({
    HUGGING_FACE_TOKEN: 't',
    HF_MODEL: 'Qwen/Qwen3.5-9B',
    HF_FALLBACK_MODELS: 'meta-llama/Llama-3.2-3B-Instruct, Qwen/Qwen3.5-9B, nope//bad',
    HF_EMBEDDING_MODEL: 'BAAI/bge-base-en-v1.5',
  });
  assert.equal(configured.model, 'Qwen/Qwen3.5-9B');
  assert.deepEqual(configured.fallbackModels, ['meta-llama/Llama-3.2-3B-Instruct']);
  assert.equal(configured.embeddingModel, 'BAAI/bge-base-en-v1.5');
});

test('Hugging Face replies use the OpenAI-compatible router payload', async () => {
  let received;
  const result = await requestHuggingFaceReply({
    systemPrompt: 'You are Ìjìròrò.',
    message: 'Ẹ káàárọ̀ meaning?',
    messages: [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Pẹ̀lẹ́' },
    ],
    config: HF_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      received = { url: String(url), options };
      return chatResponse('Good morning.');
    },
  });

  assert.equal(received.url, 'https://router.example.test/v1/chat/completions');
  assert.equal(received.options.headers.Authorization, 'Bearer hf_server_only_test_token');
  const body = JSON.parse(received.options.body);
  assert.equal(body.model, 'meta-llama/Llama-3.3-70B-Instruct');
  assert.deepEqual(body.messages.map((item) => item.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(body.messages[0].content, 'You are Ìjìròrò.');
  assert.equal(body.stream, false);
  assert.equal(result.reply, 'Good morning.');
  assert.equal(result.provider, 'huggingface');
});

test('Hugging Face credits, credentials and outages are reported clearly', async () => {
  await assert.rejects(
    requestHuggingFaceReply({
      systemPrompt: 's',
      message: 'm',
      config: HF_TEST_CONFIG,
      fetchImpl: async () => new Response('{}', { status: 402 }),
    }),
    (error) => error instanceof AiServiceError
      && error.code === 'AI_PROVIDER_CREDITS'
      && error.retryableWithAnotherProvider === true
      && /credits/i.test(error.message),
  );

  await assert.rejects(
    requestHuggingFaceReply({
      systemPrompt: 's',
      message: 'm',
      config: HF_TEST_CONFIG,
      fetchImpl: async () => new Response('{}', { status: 401 }),
    }),
    (error) => error.retryableWithAnotherProvider === true && /credentials/i.test(error.message),
  );

  await assert.rejects(
    requestHuggingFaceReply({
      systemPrompt: 's',
      message: 'm',
      config: HF_TEST_CONFIG,
      fetchImpl: async () => {
        throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
      },
    }),
    (error) => error.statusCode === 503 && error.retryableWithAnotherProvider === true,
  );
});

test('a retired Hugging Face model falls through to the next model in the chain', async () => {
  const attempts = [];
  const result = await requestHuggingFaceReply({
    systemPrompt: 's',
    message: 'm',
    config: {
      ...HF_TEST_CONFIG,
      fallbackModels: ['Qwen/Qwen3.5-9B', 'google/gemma-3-12b-it'],
    },
    fetchImpl: async (_url, options) => {
      const { model } = JSON.parse(options.body);
      attempts.push(model);
      return model === 'meta-llama/Llama-3.3-70B-Instruct'
        ? new Response('{}', { status: 404 })
        : chatResponse('Ẹ káàárọ̀', model);
    },
  });

  assert.deepEqual(attempts, ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen3.5-9B']);
  assert.equal(result.reply, 'Ẹ káàárọ̀');
  assert.equal(huggingFaceModelChain({ model: 'a/b', fallbackModels: ['a/b', 'c/d'] }).length, 2);
});

test('an empty or unreadable Hugging Face reply is rejected instead of shown to a learner', async () => {
  await assert.rejects(
    requestHuggingFaceReply({
      systemPrompt: 's',
      message: 'm',
      config: HF_TEST_CONFIG,
      fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '   ' } }] })),
    }),
    /no usable reply/,
  );
  await assert.rejects(
    requestHuggingFaceReply({
      systemPrompt: 's',
      message: 'm',
      config: HF_TEST_CONFIG,
      fetchImpl: async () => new Response('not json'),
    }),
    /unreadable response/,
  );
});

test('the conversation flow can run entirely on Hugging Face', async () => {
  const result = await generateAiConversationReply({
    language: 'yo',
    message: 'Teach me a greeting',
    config: HF_TEST_CONFIG,
    fetchImpl: async () => chatResponse('Ẹ káàárọ̀ — good morning.'),
  });
  assert.equal(result.provider, 'huggingface');
  assert.match(result.reply, /good morning/);
});

test('a failed primary provider falls back to the configured second provider', async () => {
  const calls = [];
  const result = await generateAiConversationReply({
    language: 'ig',
    message: 'Kedu ka ị mere?',
    config: {
      provider: 'gemini',
      apiKey: 'gemini-test-key',
      baseUrl: 'https://gemini.example.test/v1beta',
      model: 'gemini-flash-latest',
    },
    fallbackConfig: HF_TEST_CONFIG,
    fetchImpl: async (url) => {
      calls.push(String(url));
      if (String(url).includes('gemini.example.test')) return new Response('{}', { status: 429 });
      return chatResponse('Ọ dị mma.');
    },
  });

  assert.equal(calls.length, 2);
  assert.match(calls[0], /gemini\.example\.test/);
  assert.match(calls[1], /router\.example\.test\/v1\/chat\/completions/);
  assert.equal(result.reply, 'Ọ dị mma.');
  assert.equal(result.provider, 'huggingface');
});

test('a rejected request is not retried against the second provider', async () => {
  let calls = 0;
  await assert.rejects(
    generateAiConversationReply({
      language: 'ha',
      message: 'Sannu',
      config: {
        provider: 'gemini',
        apiKey: 'gemini-test-key',
        baseUrl: 'https://gemini.example.test/v1beta',
        model: 'gemini-flash-latest',
      },
      fallbackConfig: HF_TEST_CONFIG,
      fetchImpl: async () => {
        calls += 1;
        return new Response('{}', { status: 400 });
      },
    }),
    (error) => error.statusCode === 503,
  );
  assert.equal(calls, 1, 'a bad request must not be replayed on another provider');
});

test('AI_FALLBACK_PROVIDER only resolves when it names a different, configured provider', () => {
  const env = {
    HUGGING_FACE_TOKEN: 'hf-token',
    GEMINI_API_KEY: 'gemini-key',
    AI_FALLBACK_PROVIDER: 'huggingface',
  };
  assert.equal(getAiFallbackConfig('gemini', env).provider, 'huggingface');
  assert.equal(getAiFallbackConfig('gemini', { ...env, AI_FALLBACK_PROVIDER: '' }), null);
  assert.equal(getAiFallbackConfig('gemini', { ...env, AI_FALLBACK_PROVIDER: 'openai' }), null);
  assert.equal(getAiFallbackConfig('gemini', { AI_FALLBACK_PROVIDER: 'huggingface' }), null);
});

test('an out-of-credit provider falls back to Gemini when a Gemini key exists', () => {
  const env = {
    HUGGING_FACE_TOKEN: 'hf-token',
    GEMINI_API_KEY: 'gemini-key',
    AI_FALLBACK_PROVIDER: 'huggingface',
  };
  // The named fallback repeats the primary, so the deployment would otherwise
  // have no backup at all and every chat would fail on an empty HF balance.
  assert.equal(getAiFallbackConfig('huggingface', env).provider, 'gemini');
  assert.equal(getAiFallbackConfig('huggingface', {
    HUGGING_FACE_TOKEN: 'hf-token',
    AI_FALLBACK_PROVIDER: 'huggingface',
  }), null, 'without a Gemini key there is nothing to fall back to');
});

test('language-note embeddings use the Hugging Face embedding model when configured', async () => {
  let received;
  const embedding = await createAiKnowledgeEmbedding('Ẹ káàárọ̀ means good morning.', {
    ...HF_TEST_CONFIG,
    embeddingModel: 'BAAI/bge-base-en-v1.5',
  }, async (url, options) => {
    received = { url: String(url), options };
    return new Response(JSON.stringify({ data: [{ embedding: Array.from({ length: 768 }, () => 0.5) }] }));
  });

  assert.equal(received.url, 'https://router.example.test/v1/embeddings');
  assert.equal(JSON.parse(received.options.body).model, 'BAAI/bge-base-en-v1.5');
  assert.match(embedding, /^\[0\.5,0\.5/);

  await assert.rejects(
    createAiKnowledgeEmbedding('text', { ...HF_TEST_CONFIG, embeddingModel: 'small/model' }, async () => (
      new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }))
    )),
    /768 numeric values/,
  );
});

test('the AI conversation database reads the Supabase names this deployment actually sets', () => {
  assert.deepEqual(
    resolveSupabaseSettings({
      SUPABASE_URL: 'https://direct.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    }),
    { url: 'https://direct.supabase.co', key: 'service-key' },
  );

  assert.deepEqual(
    resolveSupabaseSettings({
      NEXT_PUBLIC_SUPABASE_URL: 'https://public.supabase.co',
      SUPABASE_SECRET_KEY: 'secret-key',
    }),
    { url: 'https://public.supabase.co', key: 'secret-key' },
  );

  assert.deepEqual(
    resolveSupabaseSettings({
      VITE_SUPABASE_PROJECT_URL: 'https://vite.supabase.co',
      SUPABASE_SECRET_KEY: 'secret-key',
    }),
    { url: 'https://vite.supabase.co', key: 'secret-key' },
  );

  assert.deepEqual(
    resolveSupabaseSettings({ SUPABASE_PROJECT_REF: 'abcdefghijklmnop', SUPABASE_SECRET_KEY: 'secret-key' }),
    { url: 'https://abcdefghijklmnop.supabase.co', key: 'secret-key' },
  );

  assert.deepEqual(resolveSupabaseSettings({}), { url: '', key: '' });
});
