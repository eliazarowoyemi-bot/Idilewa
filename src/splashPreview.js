import { supabase } from './supabaseClient.js';

const SPLASH_IMAGE = '/assets/idilewa-splash-preview-HD.png';
const SPLASH_DURATION = 2500;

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
  overlay.setAttribute('aria-label', 'Idilewa splash preview');
  overlay.innerHTML = `
    <img src="${SPLASH_IMAGE}" alt="Idilewa splash preview" />
    <button type="button" class="idilewa-splash-preview-skip">Skip →</button>
  `;
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:10000;background:#031b12;
    display:flex;align-items:center;justify-content:center;
    font-family:'Plus Jakarta Sans','Inter',system-ui,-apple-system,sans-serif;
  `;
  const style = document.createElement('style');
  style.textContent = `
    [data-idilewa-splash-preview] img { width:100%; height:100%; object-fit:contain; }
    [data-idilewa-splash-preview] .idilewa-splash-preview-skip {
      position:fixed; bottom:24px; right:24px; background:transparent;
      border:1px solid rgba(255,255,255,.35); color:#fff; font-size:.78rem;
      font-weight:600; padding:6px 14px; border-radius:999px; cursor:pointer;
    }
    @media (prefers-reduced-motion: reduce) {
      [data-idilewa-splash-preview] * { animation:none!important; transition:none!important; }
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
  overlay.querySelector('.idilewa-splash-preview-skip')?.addEventListener('click', finish);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }

  window.setTimeout(finish, SPLASH_DURATION);
}