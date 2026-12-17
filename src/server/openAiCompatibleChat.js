/**
 * Shared client for OpenAI-compatible chat completions.
 *
 * Hugging Face Inference Providers and Groq both expose
 * `POST {baseUrl}/chat/completions` with the same request and response shape,
 * so one implementation owns the payload, the model chain and the error
 * mapping. Each provider module supplies its own base URL and defaults.
 */
import { AiServiceError, MAX_AI_HISTORY_MESSAGES } from './aiConversation.js';

const MAX_REPLY_LENGTH = 8_000;
const MAX_HISTORY_CONTENT = 4_000;
const DEFAULT_MAX_TOKENS = 1_200;

export function toChatMessages(systemPrompt, message, messages) {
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

/**
 * Both providers version their API path (`/v1`). Accept a base URL with or
 * without it so configuration never produces `/v1/v1`.
 */
export function openAiBaseUrl(baseUrl, version = 'v1') {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  return new RegExp(`/${version}$`, 'i').test(trimmed) ? trimmed : `${trimmed}/${version}`;
}

/**
 * Ordered, de-duplicated model list: the configured model first, then its
 * fallbacks.
 */
export function modelChain(model, fallbackModels) {
  const candidates = [model, ...(Array.isArray(fallbackModels) ? fallbackModels : [])];
  const chain = [];
  for (const candidate of candidates) {
    const name = typeof candidate === 'string' ? candidate.trim() : '';
    if (name && !chain.includes(name)) chain.push(name);
  }
  return chain;
}

function httpError(provider, status, { creditHint }) {
  if (status === 401 || status === 403) {
    const error = new AiServiceError(
      'The AI service rejected this deployment\u2019s credentials. Check the provider key.',
      503,
    );
    error.retryableWithAnotherProvider = true;
    return error;
  }
  if (status === 402) {
    const error = new AiServiceError(creditHint, 503);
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
    return new AiServiceError(`The configured ${provider} model is unavailable. Check the model name.`, 503);
  }
  if (status === 503) {
    return new AiServiceError('The AI model is overloaded right now. Try again in a moment.', 503);
  }
  return new AiServiceError('The AI service could not complete this message. Try again shortly.', 503);
}

const RETRYABLE_MODEL_STATUSES = new Set([404, 429, 500, 502, 503]);

async function requestModel({
  provider, baseUrl, apiKey, model, systemPrompt, message, messages,
  fetchImpl, timeoutMs, maxTokens, temperature, creditHint, reasoningEffort,
}) {
  let response;
  try {
    response = await fetchImpl(`${openAiBaseUrl(baseUrl)}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: toChatMessages(systemPrompt, message, messages),
        max_tokens: maxTokens,
        temperature,
        ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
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
    wrapped.retryableWithAnotherModel = true;
    throw wrapped;
  }

  if (!response.ok) {
    const error = httpError(provider, response.status, { creditHint });
    error.retryableWithAnotherModel = RETRYABLE_MODEL_STATUSES.has(response.status);
    throw error;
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
    const error = new AiServiceError(
      filtered
        ? 'That message could not be answered. Try rephrasing it.'
        : 'The AI service returned no usable reply. Please try again.',
      502,
    );
    // A reasoning model can spend the whole budget thinking; another model may not.
    error.retryableWithAnotherModel = !filtered;
    throw error;
  }

  return {
    reply,
    model: typeof result?.model === 'string' && result.model ? result.model : model,
    provider,
  };
}

export async function requestChatCompletion({
  provider,
  baseUrl,
  apiKey,
  model,
  fallbackModels,
  systemPrompt,
  message,
  messages = [],
  fetchImpl = globalThis.fetch,
  timeouts = [25_000, 15_000, 12_000],
  maxTokens = DEFAULT_MAX_TOKENS,
  temperature = 0.6,
  reasoningEffort,
  creditHint = 'The AI provider account needs credits. Add credits or switch AI_PROVIDER.',
}) {
  const chain = modelChain(model, fallbackModels).slice(0, 3);
  if (!chain.length) {
    throw new AiServiceError('The configured AI model name is not valid.', 500);
  }

  let lastError;
  for (const [index, modelName] of chain.entries()) {
    try {
      return await requestModel({
        provider,
        baseUrl,
        apiKey,
        model: modelName,
        systemPrompt,
        message,
        messages,
        fetchImpl,
        timeoutMs: timeouts[Math.min(index, timeouts.length - 1)],
        maxTokens,
        temperature,
        creditHint,
        reasoningEffort: typeof reasoningEffort === 'function' ? reasoningEffort(modelName) : undefined,
      });
    } catch (error) {
      lastError = error;
      if (!error?.retryableWithAnotherModel) throw error;
    }
  }

  if (lastError?.retryableWithAnotherModel) lastError.retryableWithAnotherProvider = true;
  throw lastError || new AiServiceError('The AI service could not complete this message. Try again shortly.', 503);
}
