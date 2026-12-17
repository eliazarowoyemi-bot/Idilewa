/**
 * Hugging Face Inference Providers provider for Ìdíléwa AI conversation.
 *
 * Uses the OpenAI-compatible router (https://router.huggingface.co) through
 * fetch so the deployment needs no extra SDK. Selected with
 * AI_PROVIDER=huggingface.
 */
import { AiServiceError, MAX_AI_HISTORY_MESSAGES } from './aiConversation.js';

const REQUEST_TIMEOUT_MS = 25_000;
const FALLBACK_TIMEOUT_MS = 15_000;
const MAX_MODEL_ATTEMPTS = 3;
const MAX_REPLY_LENGTH = 8_000;
const MAX_REPLY_TOKENS = 1_200;
const MAX_HISTORY_CONTENT = 4_000;

function toChatMessages(systemPrompt, message, messages) {
  const history = messages
    .filter((item) => item && typeof item.content === 'string' && item.content.trim())
    .slice(-MAX_AI_HISTORY_MESSAGES)
    .map((item) => ({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: item.content.trim().slice(0, MAX_HISTORY_CONTENT),
    }));
  return [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: message },
  ];
}

function hfHttpError(status) {
  if (status === 401 || status === 403) {
    const error = new AiServiceError(
      'The AI service rejected this deployment\u2019s credentials. Check HUGGING_FACE_TOKEN.',
      503,
    );
    error.retryableWithAnotherProvider = true;
    return error;
  }
  if (status === 402) {
    const error = new AiServiceError(
      'The Hugging Face account has no Inference Providers credits left. Add credits or switch AI_PROVIDER.',
      503,
    );
    error.code = 'AI_PROVIDER_CREDITS';
    error.retryableWithAnotherProvider = true;
    return error;
  }
  if (status === 429) {
    const error = new AiServiceError('The AI service is busy. Wait a moment and try again.', 429);
    error.retryableWithAnotherProvider = true;
    return error;
  }
  if (status === 404) {
    return new AiServiceError('The configured Hugging Face model is unavailable. Check HF_MODEL.', 503);
  }
  if (status === 503) {
    return new AiServiceError('The AI model is overloaded right now. Try again in a moment.', 503);
  }
  return new AiServiceError('The AI service could not complete this message. Try again shortly.', 503);
}

const RETRYABLE_MODEL_STATUSES = new Set([404, 429, 500, 502, 503]);

function markRetryable(error, retryable) {
  error.retryableWithAnotherModel = retryable;
  return error;
}

/**
 * Ordered, de-duplicated list of models to try: the configured model first,
 * then its fallbacks.
 */
export function huggingFaceModelChain(config) {
  const candidates = [config?.model, ...(Array.isArray(config?.fallbackModels) ? config.fallbackModels : [])];
  const chain = [];
  for (const candidate of candidates) {
    const name = typeof candidate === 'string' ? candidate.trim() : '';
    if (name && !chain.includes(name)) chain.push(name);
  }
  return chain;
}

async function requestHuggingFaceModel({
  model, systemPrompt, message, messages, config, fetchImpl, timeoutMs,
}) {
  const requestUrl = `${config.baseUrl}/v1/chat/completions`;

  let response;
  try {
    response = await fetchImpl(requestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: toChatMessages(systemPrompt, message, messages),
        max_tokens: MAX_REPLY_TOKENS,
        temperature: 0.6,
        stream: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    const wrapped = new AiServiceError(
      timedOut
        ? 'The AI service took too long to reply. Try again in a moment.'
        : 'The AI service could not be reached. Try again shortly.',
      503,
      { cause: error },
    );
    wrapped.retryableWithAnotherProvider = true;
    throw markRetryable(wrapped, true);
  }

  if (!response.ok) {
    throw markRetryable(hfHttpError(response.status), RETRYABLE_MODEL_STATUSES.has(response.status));
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new AiServiceError('The AI service returned an unreadable response.', 502, { cause: error });
  }

  const choice = result?.choices?.[0];
  const reply = (typeof choice?.message?.content === 'string' ? choice.message.content : '').trim();

  if (!reply || reply.length > MAX_REPLY_LENGTH) {
    const filtered = Boolean(choice?.finish_reason === 'content_filter' || result?.error);
    throw new AiServiceError(
      filtered
        ? 'That message could not be answered. Try rephrasing it.'
        : 'The AI service returned no usable reply. Please try again.',
      502,
    );
  }

  return { reply, model: typeof result?.model === 'string' && result.model ? result.model : model, provider: 'huggingface' };
}

export async function requestHuggingFaceReply({
  systemPrompt,
  message,
  messages = [],
  config,
  fetchImpl = globalThis.fetch,
}) {
  const chain = huggingFaceModelChain(config).slice(0, MAX_MODEL_ATTEMPTS);
  if (!chain.length) {
    throw new AiServiceError('The configured Hugging Face model name is not valid.', 500);
  }

  let lastError;
  for (const [index, model] of chain.entries()) {
    const timeoutMs = index === 0 ? REQUEST_TIMEOUT_MS : FALLBACK_TIMEOUT_MS;
    try {
      return await requestHuggingFaceModel({
        model, systemPrompt, message, messages, config, fetchImpl, timeoutMs,
      });
    } catch (error) {
      lastError = error;
      if (!error?.retryableWithAnotherModel) throw error;
    }
  }

  if (lastError?.retryableWithAnotherModel) lastError.retryableWithAnotherProvider = true;
  throw lastError || new AiServiceError('The AI service could not complete this message. Try again shortly.', 503);
}

export async function createHuggingFaceEmbedding(text, config, fetchImpl = globalThis.fetch) {
  let response;
  try {
    response = await fetchImpl(`${config.baseUrl}/v1/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.embeddingModel, input: text }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    throw new AiServiceError('The language knowledge embedding model could not be reached.', 503, { cause: error });
  }
  if (!response.ok) {
    throw new AiServiceError('The language knowledge embedding model is unavailable.', 503);
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new AiServiceError('The language knowledge embedding response was invalid.', 502, { cause: error });
  }

  const embedding = result?.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length !== 768
    || embedding.some((value) => !Number.isFinite(value))) {
    throw new AiServiceError('The configured embedding model must return 768 numeric values.', 503);
  }
  return '[' + embedding.join(',') + ']';
}
