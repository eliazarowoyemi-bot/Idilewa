const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles() {
  if (document.getElementById('hero-pixels-style')) return;
  const style = document.createElement('style');
  style.id = 'hero-pixels-style';
  style.textContent = `
    #home .hero.id-hero { position: relative; overflow: hidden; background: #0a0a0f; color: #f5f5f5; }
    #home .hero.id-hero .heroText { position: relative; z-index: 2; }
    #home .hero.id-hero .art { position: relative; z-index: 2; background: transparent; }
    .heroPixelCanvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; }
    #home .hero.id-hero .heroEyebrow,
    #home .hero.id-hero h1,
    #home .hero.id-hero .heroActions,
    #home .hero.id-hero .artCaption { opacity: 0; transform: translateY(24px); }
    #home .hero.id-hero .premium-header,
    #home .hero.id-hero header { opacity: 0; transform: translateY(-16px); }
  `;
  document.head.appendChild(style);
}

function init() {
  const hero = document.querySelector('#home .hero.id-hero') || document.querySelector('#home .hero');
  if (!hero) return;
  injectStyles();
  const canvas = document.createElement('canvas');
  canvas.className = 'heroPixelCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  hero.prepend(canvas);
  const ctx = canvas.getContext('2d');

  let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const particles = [];
  const PARTICLE_COUNT = 900;
  let waveProgress = 0; // 0..1
  let waveStarted = false;
  let revealDone = false;

  function resize() {
    const rect = hero.getBoundingClientRect();
    w = Math.max(1, Math.floor(rect.width));
    h = Math.max(1, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (particles.length === 0) {
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        particles.push({
          x: Math.random() * w,
          y: (h / 2) + (Math.random() - 0.5) * (h * 0.55),
          size: 1 + Math.floor(Math.random() * 3),
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 1.4,
        });
      }
    }
  }
  resize();
  window.addEventListener('resize', resize);

  const center = () => w / 2;

  function draw(t) {
    ctx.fillStyle = 'rgba(10, 10, 15, 0.18)';
    ctx.fillRect(0, 0, w, h);
    // base dark clear occasionally
    if (t < 0.05) {
      ctx.fillStyle = '#0a0a0f';
      ctx.fillRect(0, 0, w, h);
    }
    const halfW = w / 2;
    const front = waveProgress * halfW;
    particles.forEach((p) => {
      const distFromCenter = Math.abs(p.x - center());
      const activated = distFromCenter <= front;
      if (!activated) return;
      const shimmer = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * p.speed * 3 + p.phase));
      const waveEdge = Math.max(0, 1 - Math.abs(distFromCenter - front) / (halfW * 0.18));
      const alpha = Math.min(1, shimmer * (0.5 + 0.5 * waveEdge));
      ctx.fillStyle = `rgba(212, 175, 55, ${alpha})`;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
  }

  let startTime = null;
  let rafId = null;
  function loop(ts) {
    if (startTime === null) startTime = ts;
    const t = (ts - startTime) / 1000;
    if (!waveStarted) {
      waveStarted = true;
      // start wave after a short delay
    }
    // wave expands over 1.6s, starting at 0.4s
    const waveT = Math.max(0, Math.min(1, (t - 0.4) / 1.6));
    waveProgress = waveT;
    draw(t);
    // trigger reveal when wave completes
    if (!revealDone && waveProgress >= 1) {
      revealDone = true;
      revealHero();
    }
    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }
  }
  if (!reducedMotion) {
    rafId = requestAnimationFrame(loop);
  } else {
    // reduced motion: show all particles, reveal immediately
    waveProgress = 1;
    draw(1);
    revealHero();
  }

  function revealHero() {
    if (typeof gsap === 'undefined') { forceShow(); return; }
    const tl = gsap.timeline();
    const header = document.querySelector('.premium-header, header.premium-header, .id-nav');
    if (header) {
      tl.to(header, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0);
    }
    const eyebrow = hero.querySelector('.heroEyebrow');
    if (eyebrow) {
      tl.to(eyebrow, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0.1);
    }
    const h1 = hero.querySelector('h1');
    if (h1) {
      tl.to(h1, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out' }, 0.2);
    }
    const actions = hero.querySelector('.heroActions');
    if (actions) {
      tl.to(actions, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0.35);
    }
    const art = hero.querySelector('.art');
    if (art) {
      tl.to(art, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0.45);
    }
    const caption = hero.querySelector('.artCaption');
    if (caption) {
      tl.to(caption, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 0.55);
    }
  }

  // Reveal when intro finishes (if applicable), else fallback timer.
  function forceShow() {
    const targets = ['.premium-header','header','.heroEyebrow','h1','.heroActions','.art','.artCaption'];
    targets.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
    });
  }
  function startRevealTimer() {
    window.setTimeout(() => {
      if (!revealDone) {
        waveProgress = 1;
        revealDone = true;
        if (typeof gsap !== 'undefined') revealHero(); else forceShow();
      }
    }, 5500);
  }
  window.addEventListener('idilewa:intro:done', () => {
    if (!revealDone) {
      waveProgress = 1;
      revealDone = true;
      revealHero();
    }
  }, { once: true });
  startRevealTimer();
}

// Load gsap if not present
function ensureGsap(cb) {
  if (window.gsap) { cb(); return; }
  // try dynamic import
  import('gsap').then((m) => { window.gsap = m.gsap || m.default; cb(); }).catch(() => cb());
}

function boot() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ensureGsap(init));
  } else {
    ensureGsap(init);
  }
}
boot();
