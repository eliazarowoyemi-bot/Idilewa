import { Capacitor } from '@capacitor/core';

const PRODUCTION_API_ORIGIN = 'https://idilewa.com';

export function appFetch(input, init) {
  if (!Capacitor.isNativePlatform() || typeof input !== 'string' || !input.startsWith('/api/')) {
    return globalThis.fetch(input, init);
  }

  return globalThis.fetch(new URL(input, PRODUCTION_API_ORIGIN).toString(), init);
}
