const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles() {
  if (document.getElementById('rewards-intro-style')) return;
  const style = document.createElement('style');
  style.id = 'rewards-intro-style';
  style.textContent = `
    .rewards-modal { position: fixed; inset: 0; z-index: 99999; background: rgba(8, 8, 14, 0.96); color: #f5f5f5; display: none; flex-direction: column; align-items: center; justify-content: center; padding: 24px; font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif; overflow: hidden; }
    .rewards-modal.open { display: flex; }
    .rewards-stage { position: relative; width: min(92vw, 420px); min-height: 360px; display: grid; place-items: center; }
    .rewards-step { position: absolute; inset: 0; display: grid; place-items: center; opacity: 0; }
    .rewards-step.active { opacity: 1; }
    .rewards-dots { display: flex; gap: 8px; margin-bottom: 16px; }
    .rewards-dots button { width: 8px; height: 8px; border-radius: 50%; border: 0; background: #3a3a4a; cursor: pointer; padding: 0; }
    .rewards-dots button.active { background: #d4af37; width: 22px; border-radius: 4px; }
    .reward-card { width: 260px; height: 150px; border-radius: 18px; background: linear-gradient(135deg, #1b4332, #0f2318); border: 1px solid rgba(212,175,55,0.3); padding: 18px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    .reward-card .stat { font-size: 28px; font-weight: 800; color: #d4af37; }
    .reward-card .label { font-size: 12px; color: #b8c4bb; text-transform: uppercase; letter-spacing: .12em; }
    .card-stack { position: relative; width: 260px; height: 160px; perspective: 900px; }
    .stack-card { position: absolute; inset: 0; border-radius: 18px; background: linear-gradient(135deg, #2563eb, #1d4ed8); border: 1px solid rgba(255,255,255,0.15); display: grid; place-items: center; font-weight: 800; color: #fff; font-size: 20px; box-shadow: 0 12px 30px rgba(0,0,0,0.4); }
    .icon-row { display: flex; gap: 14px; overflow: hidden; width: 100%; justify-content: center; flex-wrap: wrap; }
    .icon-chip { width: 46px; height: 46px; border-radius: 12px; background: #1a1a2a; border: 1px solid #2a2a3a; display: grid; place-items: center; font-size: 22px; }
    .rewards-cta { margin-top: 20px; background: linear-gradient(130deg, #d4af37, #b08968); color: #0a0a0f; font-weight: 800; border: 0; border-radius: 999px; padding: 14px 28px; cursor: pointer; }
    .rewards-close { position: absolute; top: 18px; right: 18px; background: transparent; border: 1px solid #3a3a4a; color: #aaa; border-radius: 999px; padding: 6px 12px; cursor: pointer; font-size: 12px; }
    .rewards-title { font-size: 20px; font-weight: 800; margin-bottom: 8px; color: #d4af37; }
    .rewards-sub { font-size: 13px; color: #9aa; text-align: center; margin-bottom: 16px; max-width: 320px; }
  `;
  document.head.appendChild(style);
}

const LANGS = ['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili', 'Pidgin'];
const ICONS = ['🇳🇬', '🌍', '📚', '🎯', '⭐', '💡', '🔥', '🏆'];

function buildModal() {
  injectStyles();
  const modal = document.createElement('div');
  modal.className = 'rewards-modal';
  modal.innerHTML = `
    <button class="rewards-close" type="button">Close</button>
    <div class="rewards-dots">
      <button data-step="0" class="active"></button>
      <button data-step="1"></button>
      <button data-step="2"></button>
    </div>
    <div class="rewards-stage">
      <div class="rewards-step active" data-step="0">
        <div>
          <div class="rewards-title">Your reward stats</div>
          <div class="rewards-sub">Track your learning progress and rewards</div>
          <div class="reward-card">
            <div class="label">Total XP</div>
            <div class="stat" data-count="1240">0</div>
            <div style="display:flex;gap:16px;margin-top:12px">
              <div><div class="label">Lessons</div><div class="stat" style="font-size:18px" data-count="24">0</div></div>
              <div><div class="label">Streak</div><div class="stat" style="font-size:18px" data-count="7">0</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="rewards-step" data-step="1">
        <div>
          <div class="rewards-title">Language cards</div>
          <div class="rewards-sub">Your learning tracks, stacked and ready</div>
          <div class="card-stack">
            ${LANGS.map((l, i) => `<div class="stack-card" data-i="${i}">${l}</div>`).join('')}
          </div>
        </div>
      </div>
      <div class="rewards-step" data-step="2">
        <div>
          <div class="rewards-title">Achievements</div>
          <div class="rewards-sub">Badges unlocked along the way</div>
          <div class="icon-row">
            ${ICONS.map((ic) => `<div class="icon-chip">${ic}</div>`).join('')}
          </div>
          <button class="rewards-cta" type="button">Continue to dashboard</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let current = 0;
  const steps = modal.querySelectorAll('.rewards-step');
  const dots = modal.querySelectorAll('.rewards-dots button');

  function showStep(n) {
    current = Math.max(0, Math.min(steps.length - 1, n));
    steps.forEach((s, i) => s.classList.toggle('active', i === current));
    dots.forEach((d, i) => d.classList.toggle('active', i === current));
    animateStep(current);
  }

  function animateStep(n) {
    if (reducedMotion) return;
    if (typeof gsap === 'undefined') return;
    if (n === 0) {
      // count up stats
      modal.querySelectorAll('[data-count]').forEach((el) => {
        const target = parseInt(el.dataset.count, 10);
        const obj = { v: 0 };
        gsap.to(obj, { v: target, duration: 1.2, ease: 'power2.out', onUpdate: () => { el.textContent = Math.floor(obj.v); } });
      });
    } else if (n === 1) {
      const cards = modal.querySelectorAll('.stack-card');
      cards.forEach((c, i) => {
        gsap.set(c, { x: 0, y: 0, rotationY: 0, z: 0, opacity: 0, scale: 0.85 });
      });
      cards.forEach((c, i) => {
        const spread = (i - (cards.length - 1) / 2) * 18;
        const lift = Math.abs(i - (cards.length - 1) / 2) * 6;
        gsap.to(c, { x: spread * 4, y: -lift * 2, rotationY: (i - 2) * 8, z: i * 10, opacity: 1, scale: 1, duration: 0.9, delay: i * 0.08, ease: 'elastic.out(1, 0.6)' });
      });
    } else if (n === 2) {
      const chips = modal.querySelectorAll('.icon-chip');
      gsap.set(chips, { opacity: 0, y: 20, x: -30 });
      gsap.to(chips, { opacity: 1, y: 0, x: 0, duration: 0.5, stagger: { each: 0.06, from: 'start' }, ease: 'power3.out' });
    }
  }

  function open() {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    showStep(0);
  }
  function close() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (window.location.hash !== '#/index' && !window.location.hash) {
      // noop
    }
  }

  modal.querySelector('.rewards-close').addEventListener('click', close);
  modal.querySelector('.rewards-cta').addEventListener('click', close);
  dots.forEach((d) => d.addEventListener('click', () => showStep(parseInt(d.dataset.step, 10))));

  // swipe support
  let startX = 0;
  modal.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  modal.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 40) {
      if (dx < 0) showStep(current + 1); else showStep(current - 1);
    }
  });

  return { open, close, modal };
}

let instance = null;
function getInstance() {
  if (!instance) instance = buildModal();
  return instance;
}

function autoOpen() {
  if (sessionStorage.getItem('rewardsIntroShown')) return;
  sessionStorage.setItem('rewardsIntroShown', '1');
  const { open } = getInstance();
  open();
}

function boot() {
  const ensureGsap = (cb) => {
    if (window.gsap) { cb(); return; }
    import('gsap').then((m) => { window.gsap = m.gsap || m.default; cb(); }).catch(() => cb());
  };
  const start = () => {
    ensureGsap(() => {
      // open after intro finishes or fallback
      window.addEventListener('idilewa:intro:done', () => { window.setTimeout(autoOpen, 400); }, { once: true });
      window.setTimeout(() => { autoOpen(); }, 6000);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
boot();

// Expose for manual reopen
window.openRewardsIntro = () => { const { open } = getInstance(); open(); };
