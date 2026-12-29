/**
 * Per-instance TTL cache for data that rarely changes.
 *
 * The cache stores the in-flight promise as well as the value, so concurrent
 * requests share one load instead of stampeding the database or storage.
 */
const entries = new Map();

export function cachedValue(key, ttlMs, load) {
  const now = Date.now();
  const entry = entries.get(key);
  if (entry && entry.expiresAt > now) return entry.promise;

  const promise = Promise.resolve().then(load);
  entries.set(key, {
    expiresAt: now + Math.max(0, Number(ttlMs) || 0),
    promise,
  });
  promise.catch(() => {
    if (entries.get(key)?.promise === promise) entries.delete(key);
  });
  return promise;
}

export function invalidateCached(prefix = '') {
  for (const key of [...entries.keys()]) {
    if (!prefix || key.startsWith(prefix)) entries.delete(key);
  }
}

export function clearCachedValues() {
  entries.clear();
}

export function cachedValueCount() {
  return entries.size;
}
