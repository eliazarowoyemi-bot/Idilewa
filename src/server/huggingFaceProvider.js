/**
 * Hugging Face Inference Providers provider for Ìdíléwa AI conversation.
 *
 * Uses the OpenAI-compatible router (https://router.huggingface.co) through
 * the shared chat client, so the deployment needs no extra SDK. Selected with
 * AI_PROVIDER=huggingface.
 */
import { AiServiceError } from './aiConversation.js';
import { modelChain, requestChatCompletion } from './openAiCompatibleChat.js';

const CREDIT_HINT = 'The Hugging Face account has no Inference Providers credits left. Add credits or switch AI_PROVIDER.';

export function huggingFaceModelChain(config) {
  return modelChain(config?.model, config?.fallbackModels);
}

export async function requestHuggingFaceReply({ systemPrompt, message, messages = [], config, fetchImpl }) {
  return requestChatCompletion({
    provider: 'huggingface',
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    fallbackModels: config.fallbackModels,
    systemPrompt,
    message,
    messages,
    fetchImpl,
    creditHint: CREDIT_HINT,
  });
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
