import { Capacitor } from '@capacitor/core';

function handleNativeAuthRedirect(rawUrl) {
  let deepLink;
  try {
    deepLink = new URL(rawUrl);
  } catch {
    return false;
  }
  if (deepLink.protocol !== 'com.idilewa.app:' || deepLink.hostname !== 'auth-callback') return false;

  const callbackUrl = new URL('/auth-callback.html', window.location.origin);
  callbackUrl.search = deepLink.search;
  callbackUrl.hash = deepLink.hash;
  if (callbackUrl.href === window.location.href) return true;
  if (window.__idilewaNativeAuthRedirect === deepLink.href) return true;
  window.__idilewaNativeAuthRedirect = deepLink.href;

  void (async () => {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.close();
    } catch {
      // Email verification can open the app without an active browser session.
    }
    window.location.replace(callbackUrl.href);
  })();
  return true;
}

if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
  void import('@capacitor/app').then(async ({ App }) => {
    await App.addListener('appUrlOpen', ({ url }) => handleNativeAuthRedirect(url));
    const launch = await App.getLaunchUrl();
    if (launch?.url) handleNativeAuthRedirect(launch.url);
  }).catch(() => {});
}
