/**
 * Groq provider for Ìdíléwa AI conversation.
 *
 * Groq serves open-weight models on its own hardware with an OpenAI-compatible
 * API and a free tier, which makes it a good second brain behind Gemini.
 * Selected with AI_PROVIDER=groq or AI_FALLBACK_PROVIDER=groq.
 */
import { requestChatCompletion } from './openAiCompatibleChat.js';

export const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
// The Llama models moved to Groq's Enterprise tier, so the defaults are the
// models its free plan lists: gpt-oss and Qwen3.
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_GROQ_FALLBACK_MODELS = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];

const CREDIT_HINT = 'The Groq account needs billing set up. Check the Groq console or switch AI_PROVIDER.';

export function groqModelChain(config) {
  return [config?.model, ...(config?.fallbackModels || [])].filter(Boolean);
}

/** gpt-oss reasons before answering; keep that short so the reply is not starved. */
export function reasoningEffortFor(model) {
  return /^openai\/gpt-oss/i.test(String(model || '')) ? 'low' : undefined;
}

export async function requestGroqReply({ systemPrompt, message, messages = [], config, fetchImpl }) {
  return requestChatCompletion({
    provider: 'groq',
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    fallbackModels: config.fallbackModels,
    systemPrompt,
    message,
    messages,
    fetchImpl,
    creditHint: CREDIT_HINT,
    reasoningEffort: reasoningEffortFor,
  });
}
