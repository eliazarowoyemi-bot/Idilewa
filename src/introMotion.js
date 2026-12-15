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

const GLYPHS = ['{', '}', '<', '>', '/', '\\', '(', ')', '[', ']', ';', ':', '=', '+', '*', '#', '@', '%', 'ẹ', 'ọ', 'ṣ', '●', '◆', '▲', '■', '★'];
const FINAL_LETTERS = ['I', 'd', 'i', 'l', 'e', 'w', 'a'];
const CAROUSEL_PHRASES = [
  'OUR LANGUAGE. OUR FUTURE.',
  'LEARN YORÙBÁ · IGBO · HAUSA',
  'CODE · CREATE · CONNECT',
  'HERITAGE · INNOVATION · CHARACTER',
];

export async function mountIdilewaIntroMotion() {
  if (document.querySelector('[data-idilewa-intro]')) return;

  const destinationPromise = resolveIntroDestination();
  const overlay = document.createElement('div');
  overlay.dataset.idilewaIntro = 'true';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Idilewa brand introduction');
  overlay.innerHTML = `
    <div class="intro-stage">
      <div class="intro-glyph-row" aria-label="Idilewa">
        ${FINAL_LETTERS.map((_, index) => `<span class="intro-glyph" data-index="${index}">${GLYPHS[index % GLYPHS.length]}</span>`).join('')}
      </div>
      <div class="intro-tree" aria-hidden="true">
        <svg width="72" height="72" viewBox="0 0 42 42" fill="none">
          <path class="sprout-stem" d="M21 33V19" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round"/>
          <path class="sprout-leaf-left" d="M21 21C21 15.5 16.5 12 11 12C11 17.5 15.5 21 21 21Z" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path class="sprout-leaf-right" d="M21 21C21 15.5 25.5 12 31 12C31 17.5 26.5 21 21 21Z" stroke="#1E5B38" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
    </div>
    <div class="intro-secondary">
      <div class="intro-tagline">${CAROUSEL_PHRASES[0]}</div>
      <button type="button" class="intro-pill">Start Learning</button>
      <div class="intro-price">Free to start · No card needed</div>
    </div>
    <button type="button" class="idilewa-intro-skip">Skip →</button>
    <div class="bottom-bar"></div>`;
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:9999;background:#F8FAF8;
    display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;gap:28px;
    font-family:'Plus Jakarta Sans','Inter',system-ui,-apple-system,sans-serif`;
  const lockup = document.createElement('style');
  lockup.textContent = `
    [data-idilewa-intro] .intro-stage{display:flex;align-items:center;gap:24px;flex-wrap:wrap;justify-content:center}
    [data-idilewa-intro] .intro-glyph-row{display:flex;align-items:baseline;font-size:clamp(2.6rem,6vw,4rem);font-weight:700;color:#0F2318;line-height:1;letter-spacing:-.02em}
    [data-idilewa-intro] .intro-glyph{display:inline-block;min-width:1ch;text-align:center}
    [data-idilewa-intro] .intro-tree{display:grid;place-items:center}
    [data-idilewa-intro] .intro-secondary{display:flex;flex-direction:column;align-items:center;gap:14px;min-height:120px}
    [data-idilewa-intro] .intro-tagline{font-size:clamp(.72rem,1.6vw,.9rem);font-weight:600;color:#5C7165;text-transform:uppercase;letter-spacing:.14em;text-align:center}
    [data-idilewa-intro] .intro-pill{background:linear-gradient(130deg,#2563eb,#1d4ed8);color:#fff;font-weight:800;border:0;border-radius:999px;padding:14px 26px;cursor:pointer;box-shadow:0 8px 20px rgba(37,99,235,.28)}
    [data-idilewa-intro] .intro-price{font-size:.82rem;color:#5C7165}
    [data-idilewa-intro] .idilewa-intro-skip{position:fixed;bottom:24px;right:24px;background:transparent;border:1px solid #D3E7D8;color:#5C7165;font-size:.78rem;font-weight:600;padding:6px 14px;border-radius:999px;cursor:pointer}
    [data-idilewa-intro] .bottom-bar{position:fixed;bottom:0;left:0;right:0;height:5px;background:#2E7D4F}
    @media(max-width:560px){[data-idilewa-intro] .intro-glyph-row{font-size:clamp(2rem,10vw,2.6rem)}[data-idilewa-intro] .intro-stage{gap:12px}}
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
    try { window.dispatchEvent(new CustomEvent('idilewa:intro:done')); } catch (e) {}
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
    gsap.set('.intro-glyph', { opacity: 0, y: 24, scale: 0.6 });
    gsap.set('.intro-tree', { y: 0, opacity: 1 });
    gsap.set('.intro-secondary', { opacity: 0, y: 24 });
    gsap.set('.intro-pill', { opacity: 0, y: 16 });
    gsap.set('.intro-price', { opacity: 0, y: 16 });
    gsap.set('.bottom-bar', { scaleX: 0, transformOrigin: '0% 50%' });

    // Glyph morphing: cycle random glyphs then settle to final letters.
    const glyphEls = Array.from(overlay.querySelectorAll('.intro-glyph'));
    glyphEls.forEach((el, index) => {
      let ticks = 0;
      const maxTicks = 10 + index * 2;
      const interval = window.setInterval(() => {
        ticks += 1;
        if (ticks >= maxTicks) {
          window.clearInterval(interval);
          el.textContent = FINAL_LETTERS[index];
          gsap.to(el, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.7)' });
        } else {
          el.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      }, 70);
    });

    const timeline = gsap.timeline({ onComplete: finish });
    timeline
      .to('.intro-glyph', { opacity: 1, y: 0, scale: 1, duration: 0.4, stagger: 0.06, ease: 'power3.out' }, 0.1)
      .to('.intro-tree', { y: 220, opacity: 0, duration: 0.7, ease: 'power2.in' }, 1.6)
      .to('.intro-secondary', { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 2.0)
      .to('.intro-pill', { opacity: 1, y: 0, duration: 0.5, ease: 'back.out(1.5)' }, 2.2)
      .to('.intro-price', { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 2.35)
      .to('.bottom-bar', { scaleX: 1, duration: 4.3, ease: 'none' }, 0)
      .to(overlay, { opacity: 0, y: -16, duration: 0.6, ease: 'power2.inOut' }, 4.4);

    // Text carousel: cycle the tagline through phrases.
    const taglineEl = overlay.querySelector('.intro-tagline');
    let phraseIndex = 0;
    const cyclePhrase = () => {
      if (finished) return;
      phraseIndex = (phraseIndex + 1) % CAROUSEL_PHRASES.length;
      gsap.to(taglineEl, {
        opacity: 0,
        duration: 0.25,
        onComplete: () => {
          taglineEl.textContent = CAROUSEL_PHRASES[phraseIndex];
          gsap.to(taglineEl, { opacity: 1, duration: 0.35 });
        },
      });
    };
    const carouselTimer = window.setInterval(cyclePhrase, 1200);
    window.addEventListener('pagehide', () => window.clearInterval(carouselTimer), { once: true });

    const resolveDestination = async () => {
      destination = await destinationPromise;
    };
    void resolveDestination();
  }, overlay);

  window.addEventListener('pagehide', () => ctx.revert(), { once: true });
}
