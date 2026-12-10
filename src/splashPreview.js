import { supabase } from './supabaseClient.js';

const SPLASH_IMAGE = 'https://hebbkx1anhila5yf.public.blob.vercel-storage.com/file_0000000059d48243b7b3ad464c31723f-RNOg1fTa9z4tcLSJLqGFnsbCTXkbs5.png';
const SPLASH_DURATION = 5000;

export async function mountIdilewaSplashPreview() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('[data-idilewa-splash-preview]')) return;

  let session = null;
  try {
    const { data } = supabase ? await supabase.auth.getSession() : { data: null };
    session = data?.session;
  } catch (error) {
    console.error('Splash preview session check failed:', error);
    return;
  }
  // Only existing signed-in users see the splash preview.
  if (!session?.user) return;

  const overlay = document.createElement('div');
  overlay.dataset.idilewaSplashPreview = 'true';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Idilewa splash preview');
  overlay.innerHTML = `<img src="${SPLASH_IMAGE}" alt="Ìdíléwa — Preserving and Promoting African Voice" />`;
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:10000;background:#031b12;
    display:flex;align-items:center;justify-content:center;
    font-family:'Plus Jakarta Sans','Inter',system-ui,-apple-system,sans-serif;
  `;
  const style = document.createElement('style');
  style.textContent = `
    [data-idilewa-splash-preview] img { width:100%; height:100%; object-fit:cover; }
    @media (prefers-reduced-motion: reduce) {
      [data-idilewa-splash-preview] { scroll-behavior:auto; }
    }
  `;
  document.head.append(style);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    document.body.style.overflow = '';
    overlay.remove();
    style.remove();
  };
  const image = overlay.querySelector('img');
  const startDuration = () => window.setTimeout(finish, SPLASH_DURATION);
  if (image?.complete && image.naturalWidth > 0) {
    startDuration();
  } else {
    image?.addEventListener('load', startDuration, { once: true });
    image?.addEventListener('error', startDuration, { once: true });
  }
}
