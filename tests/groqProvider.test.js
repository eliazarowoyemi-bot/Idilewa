import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AiServiceError,
  DEFAULT_AI_PROVIDER,
  getAiFallbackConfig,
  getAiFallbackConfigs,
  getGroqConfig,
  resolveAiProvider,
} from '../src/server/aiConversation.js';
import {
  DEFAULT_GROQ_FALLBACK_MODELS,
  DEFAULT_GROQ_MODEL,
  reasoningEffortFor,
  requestGroqReply,
} from '../src/server/groqProvider.js';

const GROQ_TEST_CONFIG = {
  provider: 'groq',
  apiKey: 'groq_server_only_test_token',
  baseUrl: 'https://api.groq.com/openai/v1',
  model: 'openai/gpt-oss-120b',
  fallbackModels: ['openai/gpt-oss-20b'],
  embeddingModel: '',
};

function chatResponse(content, model = 'openai/gpt-oss-120b') {
  return new Response(JSON.stringify({
    model,
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('Groq configuration needs a key and keeps the model name safe', () => {
  assert.throws(
    () => getGroqConfig({}),
    (error) => error instanceof AiServiceError && error.code === 'AI_PROVIDER_NOT_CONFIGURED',
  );

  const config = getGroqConfig({ GROQ_API_KEY: 'groq-key' });
  assert.equal(config.provider, 'groq');
  assert.equal(config.model, DEFAULT_GROQ_MODEL);
  assert.equal(config.baseUrl, 'https://api.groq.com/openai/v1');
  assert.deepEqual(config.fallbackModels, DEFAULT_GROQ_FALLBACK_MODELS);

  const withFallbacks = getGroqConfig({
    GROQ_API_KEY: 'groq-key',
    GROQ_MODEL: 'llama-3.1-8b-instant',
    GROQ_FALLBACK_MODELS: 'llama-3.3-70b-versatile, ../bad, llama-3.3-70b-versatile',
  });
  assert.deepEqual(withFallbacks.fallbackModels, ['llama-3.3-70b-versatile']);

  assert.throws(() => getGroqConfig({ GROQ_API_KEY: 'k', GROQ_MODEL: 'bad model!' }), /not valid/);
  assert.throws(() => getGroqConfig({ GROQ_API_KEY: 'k', GROQ_BASE_URL: 'ftp://groq.test' }), /valid URL/);
});

test('Groq defaults to models its free plan serves', () => {
  // Llama moved to the Enterprise tier, so a free key needs the gpt-oss/Qwen chain.
  assert.equal(DEFAULT_GROQ_MODEL, 'openai/gpt-oss-120b');
  assert.deepEqual(DEFAULT_GROQ_FALLBACK_MODELS, ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);
  assert.equal(reasoningEffortFor('openai/gpt-oss-120b'), 'low');
  assert.equal(reasoningEffortFor('qwen/qwen3.8-27b'), undefined);
});

test('Groq is opt-in and Gemini stays the default', () => {
  assert.equal(DEFAULT_AI_PROVIDER, 'gemini');
  assert.equal(resolveAiProvider({ AI_PROVIDER: 'groq' }), 'groq');
  assert.equal(resolveAiProvider({ AI_PROVIDER: 'GROQ' }), 'groq');
});

test('Groq replies use the OpenAI-compatible payload', async () => {
  let received;
  const result = await requestGroqReply({
    systemPrompt: 'You are Ìjìròrò.',
    message: 'Ẹ káàárọ̀ meaning?',
    messages: [{ role: 'user', content: 'Hello' }],
    config: GROQ_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      received = { url: String(url), options };
      return chatResponse('Good morning.');
    },
  });

  assert.equal(received.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(received.options.headers.Authorization, 'Bearer groq_server_only_test_token');
  const body = JSON.parse(received.options.body);
  assert.equal(body.model, 'openai/gpt-oss-120b');
  assert.deepEqual(body.messages.map((item) => item.role), ['system', 'user', 'user']);
  assert.equal(body.stream, false);
  assert.equal(body.reasoning_effort, 'low', 'gpt-oss keeps its thinking short');
  assert.equal(result.reply, 'Good morning.');
  assert.equal(result.provider, 'groq');
});

test('Groq walks the model chain when a model is unavailable', async () => {
  const seen = [];
  const result = await requestGroqReply({
    systemPrompt: 'You are Ìjìròrò.',
    message: 'Hello',
    config: GROQ_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      const model = JSON.parse(options.body).model;
      seen.push(model);
      if (model === 'openai/gpt-oss-120b') return new Response('{}', { status: 404 });
      return chatResponse('Hello back.', model);
    },
  });

  assert.deepEqual(seen, ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  assert.equal(result.model, 'openai/gpt-oss-20b');
});

test('Groq reports missing credits and rejects empty replies', async () => {
  await assert.rejects(
    requestGroqReply({
      systemPrompt: 'You are Ìjìròrò.',
      message: 'Hello',
      config: { ...GROQ_TEST_CONFIG, fallbackModels: [] },
      fetchImpl: async () => new Response('{}', { status: 402 }),
    }),
    (error) => error instanceof AiServiceError
      && error.code === 'AI_PROVIDER_CREDITS'
      && /billing/.test(error.message),
  );

  await assert.rejects(
    requestGroqReply({
      systemPrompt: 'You are Ìjìròrò.',
      message: 'Hello',
      config: { ...GROQ_TEST_CONFIG, fallbackModels: [] },
      fetchImpl: async () => chatResponse('   '),
    }),
    /no usable reply/,
  );
});

test('the fallback chain accepts several providers in order', () => {
  const env = {
    GEMINI_API_KEY: 'gemini-key',
    GROQ_API_KEY: 'groq-key',
    HUGGING_FACE_TOKEN: 'hf-key',
    AI_FALLBACK_PROVIDER: 'groq, huggingface, unknown, groq',
  };
  const chain = getAiFallbackConfigs('gemini', env);
  // Hugging Face was retired, so naming it is ignored rather than fatal.
  assert.deepEqual(chain.map((config) => config.provider), ['groq']);
  assert.equal(getAiFallbackConfig('gemini', env).provider, 'groq');

  // Providers without credentials are skipped, not fatal.
  const partial = getAiFallbackConfigs('gemini', {
    GEMINI_API_KEY: 'gemini-key',
    AI_FALLBACK_PROVIDER: 'groq,huggingface',
  });
  assert.deepEqual(partial, []);
});
