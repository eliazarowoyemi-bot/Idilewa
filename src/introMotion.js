import gsap from 'gsap';
import { supabase } from './supabaseClient.js';

function roleDestination(role) {
  switch (String(role || '').toLowerCase()) {
    case 'parent':
      return '#/parent-dashboard';
    case 'educator':
    case 'tutor':
      return '#/tutor-profile';
    case 'child':
      return '#/profile';
    default:
      return '#/index';
  }
}

export async function resolveIntroDestination() {
  if (!supabase) return '#/index';
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session?.user) return '#/index';

    let role = session.user.user_metadata?.role;
    if (!role) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .maybeSingle();
      role = profile?.role;
    }
    return roleDestination(role);
  } catch (error) {
    console.error('Supabase intro session check failed:', error);
    return '#/index';
  }
}

export async function mountIdilewaIntroMotion() {
  if (document.querySelector('[data-idilewa-intro]')) return;

  const destinationPromise = resolveIntroDestination();
  const overlay = document.createElement('div');
  overlay.dataset.idilewaIntro = 'true';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Idilewa brand introduction');
  overlay.innerHTML = `
    <div class="idilewa-intro-lockup">
      <div class="badge-box">
        <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
          <path class="sprout-stem" d="M21 33V19" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round"/>
          <path class="sprout-leaf-left" d="M21 21C21 15.5 16.5 12 11 12C11 17.5 15.5 21 21 21Z" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path class="sprout-leaf-right" d="M21 21C21 15.5 25.5 12 31 12C31 17.5 26.5 21 21 21Z" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <div class="wordmark-wrap">
        <div class="wordmark" aria-label="Ìdíléwa">
          ${['I', 'd', 'i', 'l', 'e', 'w', 'a'].map((char, index) => `
            <span class="wordmark-char">${index === 0 ? '<span class="tonal-mark">&#768;</span>' : ''}${index === 2 ? '<span class="tonal-mark">&#769;</span>' : ''}${index === 4 ? '<span class="tonal-mark">&#769;</span>' : ''}${index === 0 || index === 2 ? 'ı' : char}</span>
          `).join('')}
        </div>
        <div class="tagline-text">OUR LANGUAGE. OUR FUTURE.</div>
      </div>
    </div>
    <button type="button" class="idilewa-intro-skip">Skip →</button>
    <div class="bottom-bar"></div>`;
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:9999;background:#F8FAF8;
    display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;
    font-family:'Plus Jakarta Sans','Inter',system-ui,-apple-system,sans-serif`;
  const lockup = document.createElement('style');
  lockup.textContent = `
    [data-idilewa-intro] .idilewa-intro-lockup{display:flex;align-items:center;gap:20px}
    [data-idilewa-intro] .badge-box{width:84px;height:84px;border-radius:22px;background:#E8F3EB;border:2px solid #D3E7D8;display:grid;place-items:center;flex-shrink:0;box-shadow:0 10px 30px rgba(20,60,35,.06)}
    [data-idilewa-intro] .wordmark-wrap{overflow:hidden;white-space:nowrap}
    [data-idilewa-intro] .wordmark{display:flex;align-items:baseline;font-size:clamp(2.2rem,5vw,3.25rem);font-weight:700;color:#0F2318;line-height:1.1;letter-spacing:-.02em;padding-top:10px}
    [data-idilewa-intro] .wordmark-char{position:relative;display:inline-block}
    [data-idilewa-intro] .tonal-mark{position:absolute;top:-.18em;font-size:.65em}
    [data-idilewa-intro] .wordmark-char:nth-child(1) .tonal-mark{left:12%}
    [data-idilewa-intro] .wordmark-char:nth-child(3) .tonal-mark{left:20%}
    [data-idilewa-intro] .wordmark-char:nth-child(5) .tonal-mark{left:28%}
    [data-idilewa-intro] .tagline-text{margin-top:6px;font-size:clamp(.68rem,1.5vw,.84rem);font-weight:600;color:#5C7165;text-transform:uppercase}
    [data-idilewa-intro] .idilewa-intro-skip{position:fixed;bottom:24px;right:24px;background:transparent;border:1px solid #D3E7D8;color:#5C7165;font-size:.78rem;font-weight:600;padding:6px 14px;border-radius:999px;cursor:pointer}
    [data-idilewa-intro] .bottom-bar{position:fixed;bottom:0;left:0;right:0;height:5px;background:#2E7D4F}
    @media(max-width:560px){[data-idilewa-intro] .idilewa-intro-lockup{gap:12px}[data-idilewa-intro] .badge-box{width:68px;height:68px;border-radius:18px}[data-idilewa-intro] .wordmark{font-size:clamp(1.75rem,9vw,2.35rem)}}
    @media(prefers-reduced-motion:reduce){[data-idilewa-intro] *{animation:none!important;transition:none!important}}
  `;
  document.head.append(lockup);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';

  let destination = await destinationPromise;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    document.body.style.overflow = '';
    overlay.remove();
    lockup.remove();
    if (window.location.hash !== destination) {
      window.location.hash = destination;
    }
  };
  overlay.querySelector('.idilewa-intro-skip')?.addEventListener('click', finish);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }

  const ctx = gsap.context(() => {
    const stem = overlay.querySelector('.sprout-stem');
    const leftLeaf = overlay.querySelector('.sprout-leaf-left');
    const rightLeaf = overlay.querySelector('.sprout-leaf-right');
    [stem, leftLeaf, rightLeaf].forEach((element) => {
      if (!element) return;
      const length = element.getTotalLength();
      gsap.set(element, { strokeDasharray: length, strokeDashoffset: length });
    });
    gsap.set('.badge-box', { scale: 0, rotation: -12, transformOrigin: '50% 50%' });
    gsap.set('.wordmark-char', { y: 26, opacity: 0 });
    gsap.set('.tonal-mark', { y: -18, opacity: 0, scale: 0.6 });
    gsap.set('.tagline-text', { y: 12, opacity: 0, letterSpacing: '0.28em' });
    gsap.set('.bottom-bar', { scaleX: 0, transformOrigin: '0% 50%' });

    const timeline = gsap.timeline({ onComplete: finish });
    timeline
      .to('.badge-box', { scale: 1, rotation: 0, duration: 0.65, ease: 'back.out(1.7)' })
      .to(stem, { strokeDashoffset: 0, duration: 0.4, ease: 'power2.out' }, '-=0.25')
      .to([leftLeaf, rightLeaf], { strokeDashoffset: 0, duration: 0.45, stagger: 0.08, ease: 'power2.out' }, '-=0.15')
      .fromTo('.wordmark-wrap', { width: 0, opacity: 0 }, { width: 'auto', opacity: 1, duration: 0.55, ease: 'power3.inOut' }, '+=0.1')
      .to('.wordmark-char', { y: 0, opacity: 1, duration: 0.5, stagger: 0.055, ease: 'power3.out' }, '-=0.35')
      .to('.tonal-mark', { y: 0, opacity: 1, scale: 1, duration: 0.35, stagger: 0.08, ease: 'back.out(2.2)' }, '-=0.25')
      .to('.tagline-text', { y: 0, opacity: 1, letterSpacing: '0.14em', duration: 0.65, ease: 'power2.out' }, '-=0.15')
      .to('.bottom-bar', { scaleX: 1, duration: 4.3, ease: 'none' }, 0)
      .to(overlay, { opacity: 0, y: -16, duration: 0.6, ease: 'power2.inOut' }, 4.4);

    const resolveDestination = async () => {
      destination = await destinationPromise;
    };
    void resolveDestination();
  }, overlay);

  window.addEventListener('pagehide', () => ctx.revert(), { once: true });
}
