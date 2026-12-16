/**
 * Google Identity Services (GIS) sign-in.
 *
 * The GIS button opens a Google popup that shows "to continue to idilewa.com"
 * (this site) instead of the Supabase project URL. Google returns an ID token
 * that Idilewa exchanges for a Supabase session with signInWithIdToken.
 */
const GOOGLE_CLIENT_ID = import.meta.env?.VITE_GOOGLE_CLIENT_ID
  || '73191114288-nrrs9l5no0rck0idh15mql9smeib73or.apps.googleusercontent.com';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let scriptPromise = null;
let activeCredentialHandler = null;

function loadGoogleScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google sign-in is not available here.'));
  }
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      let script = document.querySelector('script[data-google-gsi]');
      if (!script) {
        script = document.createElement('script');
        script.src = GIS_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.dataset.googleGsi = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', () => {
        if (window.google?.accounts?.id) resolve(window.google);
        else reject(new Error('Google sign-in did not start.'));
      }, { once: true });
      script.addEventListener('error', () => {
        scriptPromise = null;
        reject(new Error('Google sign-in could not be loaded. Check your connection and try again.'));
      }, { once: true });
    });
  }
  return scriptPromise;
}

async function sha256Hex(value) {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Supabase compares sha256(raw nonce) with the nonce claim in Google's ID
 * token, so Google receives the hash and Supabase receives the raw value.
 */
export async function createGoogleNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return { raw, hashed: await sha256Hex(raw) };
}

export async function mountGoogleIdentityButton(container, {
  action = 'signin',
  onCredential,
  onError,
} = {}) {
  const google = await loadGoogleScript();
  const nonce = await createGoogleNonce();
  activeCredentialHandler = onCredential;
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    ux_mode: 'popup',
    auto_select: false,
    cancel_on_tap_outside: true,
    nonce: nonce.hashed,
    callback: (response) => {
      if (response?.credential) activeCredentialHandler?.(response, nonce.raw);
      else onError?.(new Error('Google did not return a sign-in credential. Please try again.'));
    },
  });
  container.replaceChildren();
  google.accounts.id.renderButton(container, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: action === 'signup' ? 'signup_with' : 'signin_with',
    shape: 'pill',
    logo_alignment: 'center',
    width: 280,
  });
  return nonce;
}
