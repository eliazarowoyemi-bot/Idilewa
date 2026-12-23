import { getOptionalSessionAccessToken } from './supabaseClient.js';

const CACHE_MS = 20_000;
let cached = null;

function headers(token) {
  return { Accept: 'application/json', Authorization: `Bearer ${token}` };
}

/**
 * The learner's balance for today. Cached briefly because the meter asks on
 * every route change and the answer only moves when the child does something.
 */
export async function fetchCreditStatus({ force = false } = {}) {
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.status;
  const token = await getOptionalSessionAccessToken();
  if (!token) return { applies: false };
  try {
    const response = await fetch('/api/credits/status', { headers: headers(token), cache: 'no-store' });
    if (!response.ok) return { applies: false };
    const status = await response.json();
    cached = { at: Date.now(), status };
    return status;
  } catch {
    return { applies: false };
  }
}

export function rememberCreditStatus(status) {
  if (status && typeof status === 'object') cached = { at: Date.now(), status };
}

/** Charges one activity the server never sees, such as a game round. */
export async function spendCredits(feature) {
  const token = await getOptionalSessionAccessToken();
  if (!token) return { applies: false, exhausted: false };
  const response = await fetch('/api/credits/spend', {
    method: 'POST',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature }),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => null);
  if (response.status === 402) {
    reportCreditExhaustion(result);
    return { applies: true, exhausted: true, credits: result?.credits || null };
  }
  if (!response.ok || !result) return { applies: false, exhausted: false };
  const status = { applies: true, ...result };
  rememberCreditStatus(status);
  notifyCreditsChanged(status);
  return { applies: true, exhausted: false, credits: status };
}

/**
 * Called from any client that receives a 402. One event keeps the paywall in a
 * single place instead of every feature growing its own dialog.
 */
export function reportCreditExhaustion(payload) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('idilewa:credits-exhausted', { detail: payload || null }));
}

export function notifyCreditsChanged(status) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('idilewa:credits-changed', { detail: status || null }));
}

/**
 * Turns a failed response into an Error, and rings the paywall when the failure
 * was the daily limit rather than a broken service.
 */
export async function readCreditFailure(response, fallbackMessage) {
  const result = await response.json().catch(() => null);
  if (response.status === 402 && result?.code === 'credits_exhausted') {
    reportCreditExhaustion(result);
  }
  const error = new Error(typeof result?.error === 'string' ? result.error : fallbackMessage);
  error.status = response.status;
  error.code = result?.code || '';
  error.credits = result?.credits || null;
  return error;
}
