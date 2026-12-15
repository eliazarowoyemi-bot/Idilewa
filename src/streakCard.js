const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles() {
  if (document.getElementById('id-streakcard-style')) return;
  const style = document.createElement('style');
  style.id = 'id-streakcard-style';
  style.textContent = `
    .id-streakcard {
      margin: 0 0 18px;
      border-radius: 20px;
      overflow: hidden;
      background: #FFFFFF;
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 26px rgba(15, 23, 42, 0.07);
    }
    .id-streakcard__scene {
      position: relative;
      height: 230px;
      overflow: hidden;
      background: linear-gradient(180deg, #c9e9f6 0%, #e4f4fb 26%, #f8fcfe 48%, #FFFFFF 70%);
    }
    .id-streakcard__glow {
      position: absolute;
      left: 50%;
      top: 52%;
      width: 190px;
      height: 120px;
      margin: -60px 0 0 -95px;
      border-radius: 50%;
      background: radial-gradient(ellipse at center, rgba(255, 140, 40, 0.34) 0%, rgba(255, 160, 70, 0.14) 42%, transparent 72%);
      filter: blur(6px);
      animation: idFlameGlow 2.6s ease-in-out infinite;
      pointer-events: none;
    }
    @keyframes idFlameGlow {
      0%, 100% { opacity: 0.72; transform: scale(0.94); }
      50% { opacity: 1; transform: scale(1.06); }
    }
    .id-streakcard__badge {
      position: absolute;
      left: 50%;
      bottom: 24px;
      width: 128px;
      height: 146px;
      margin-left: -64px;
      transform-origin: 50% 78%;
      animation: idFlameBreathe 2.4s cubic-bezier(0.45, 0, 0.55, 1) infinite;
      filter: drop-shadow(0 10px 16px rgba(255, 106, 26, 0.22));
    }
    @keyframes idFlameBreathe {
      0%, 100% { transform: scale(1, 1) rotate(0deg); }
      35% { transform: scale(1.045, 1.06) rotate(-1.4deg); }
      70% { transform: scale(0.985, 0.99) rotate(1.2deg); }
    }
    .id-streakcard__badge svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: visible; }
    .id-streakcard__num {
      position: absolute;
      left: 0;
      right: 0;
      top: 52%;
      transform: translateY(-44%);
      text-align: center;
      font-size: 60px;
      line-height: 1;
      font-weight: 800;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: #FFFFFF;
      pointer-events: none;
    }
    .id-streakcard__num.is-small { font-size: 44px; }
    .id-streakcard__embers {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .id-streakcard__ember {
      position: absolute;
      left: var(--x, 50%);
      top: var(--y, 44%);
      width: var(--size, 6px);
      height: var(--size, 6px);
      border-radius: 50% 50% 50% 50% / 62% 62% 38% 38%;
      background: linear-gradient(180deg, #ffb347 0%, #ff7a1a 70%, #f25c00 100%);
      opacity: 0;
      will-change: transform, opacity;
      animation: idFlameEmber var(--dur, 3.2s) cubic-bezier(0.35, 0.1, 0.6, 0.95) infinite;
      animation-delay: var(--delay, 0s);
    }
    .id-streakcard__ember.is-soft { filter: blur(1.6px); }
    @keyframes idFlameEmber {
      0% { opacity: 0; transform: translate(0, 0) scale(0.5) rotate(0deg); }
      14% { opacity: 0.95; }
      55% { opacity: 0.85; transform: translate(calc(var(--drift, 12px) * 0.65), calc(var(--rise, -130px) * 0.55)) scale(1) rotate(14deg); }
      82% { opacity: 0.4; }
      100% { opacity: 0; transform: translate(var(--drift, 12px), var(--rise, -130px)) scale(0.4) rotate(26deg); }
    }
    .id-streakcard.is-paused * { animation-play-state: paused !important; }

    .id-streakcard__content { padding: 18px 20px 20px; }
    .id-streakcard__top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .id-streakcard__kicker {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 11px;
      border-radius: 9999px;
      background: #fff1d2;
      color: #7a4f00;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.02em;
    }
    .id-streakcard__sound {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      padding: 0 14px;
      border-radius: 9999px;
      border: 1px solid rgba(15, 23, 42, 0.12);
      background: #FFFFFF;
      color: #0F172A;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-streakcard__sound:active { transform: scale(0.98); }
    .id-streakcard__sound:focus-visible { outline: 2px solid rgba(27, 67, 50, 0.5); outline-offset: 2px; }
    .id-streakcard__sound[aria-pressed="true"] { background: #1b4332; color: #FFFFFF; border-color: #1b4332; }
    .id-streakcard__sound svg { width: 16px; height: 16px; flex: 0 0 auto; }
    .id-streakcard__sound .is-on { display: none; }
    .id-streakcard__sound[aria-pressed="true"] .is-on { display: block; }
    .id-streakcard__sound[aria-pressed="true"] .is-off { display: none; }
    .id-streakcard__title {
      margin: 12px 0 4px;
      font-size: 20px;
      letter-spacing: -0.02em;
      color: #0F172A;
    }
    .id-streakcard__copy {
      margin: 0;
      color: #475569;
      font-size: 13.5px;
      line-height: 1.5;
    }

    @media (prefers-reduced-motion: reduce) {
      .id-streakcard__glow,
      .id-streakcard__badge { animation: none !important; }
      .id-streakcard__ember { animation: none !important; opacity: 0.55; }
      .id-streakcard__ember:nth-child(n+7) { display: none; }
    }
    @media (max-width: 380px) {
      .id-streakcard__badge { width: 112px; height: 128px; margin-left: -56px; }
      .id-streakcard__num { font-size: 52px; }
      .id-streakcard__num.is-small { font-size: 38px; }
    }
  `;
  document.head.appendChild(style);
}

function flameSvg() {
  return `<svg viewBox="0 0 160 180" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="idFlameFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ff8a2b"/>
        <stop offset="1" stop-color="#ff6a00"/>
      </linearGradient>
    </defs>
    <path d="M80 178 C44 178 18 152 18 118 C18 98 28 82 44 72 C44 60 50 50 60 42 C62 54 67 62 74 66 C78 46 84 28 88 10 C110 34 124 58 134 86 C140 98 142 108 142 118 C142 152 116 178 80 178 Z" fill="url(#idFlameFill)"/>
  </svg>`;
}

function buildEmbers(layer) {
  const specs = [
    { x: '50%', y: '42%', size: 6, rise: -150, drift: 10, dur: 3.2, delay: 0 },
    { x: '44%', y: '38%', size: 5, rise: -122, drift: -14, dur: 2.7, delay: 0.7 },
    { x: '56%', y: '40%', size: 7, rise: -166, drift: 20, dur: 3.6, delay: 1.4, soft: true },
    { x: '49%', y: '30%', size: 4, rise: -96, drift: -8, dur: 2.4, delay: 2.1 },
    { x: '53%', y: '34%', size: 5, rise: -128, drift: 16, dur: 3.0, delay: 1.0 },
    { x: '47%', y: '44%', size: 6, rise: -140, drift: -18, dur: 3.4, delay: 2.7, soft: true },
    { x: '51%', y: '46%', size: 4, rise: -104, drift: 6, dur: 2.5, delay: 3.2 },
    { x: '42%', y: '36%', size: 3, rise: -88, drift: -10, dur: 2.2, delay: 1.8 },
    { x: '58%', y: '44%', size: 5, rise: -118, drift: 12, dur: 2.9, delay: 0.4 },
    { x: '55%', y: '24%', size: 6, rise: -84, drift: 14, dur: 2.6, delay: 2.4, soft: true },
    { x: '46%', y: '22%', size: 3, rise: -64, drift: -6, dur: 2.0, delay: 1.2 },
    { x: '52%', y: '36%', size: 5, rise: -136, drift: -12, dur: 3.1, delay: 3.6 },
  ];
  specs.forEach((s) => {
    const ember = document.createElement('span');
    ember.className = `id-streakcard__ember${s.soft ? ' is-soft' : ''}`;
    ember.style.setProperty('--x', s.x);
    ember.style.setProperty('--y', s.y);
    ember.style.setProperty('--size', `${s.size}px`);
    ember.style.setProperty('--rise', `${s.rise}px`);
    ember.style.setProperty('--drift', `${s.drift}px`);
    ember.style.setProperty('--dur', `${s.dur}s`);
    ember.style.setProperty('--delay', `${s.delay}s`);
    layer.appendChild(ember);
  });
}

const SOUND_ICON_OFF = `<svg class="is-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>`;
const SOUND_ICON_ON = `<svg class="is-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;

function createCrackle() {
  let ctx = null;
  let master = null;
  let noise = null;
  let timer = null;
  let running = false;

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.4);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function pop() {
    if (!running || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500 + Math.random() * 2800;
    filter.Q.value = 1.4 + Math.random() * 2.2;
    const gain = ctx.createGain();
    const peak = 0.35 + Math.random() * 0.6;
    const dur = 0.02 + Math.random() * 0.045;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(now);
    src.stop(now + dur + 0.02);
    if (Math.random() < 0.3) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150 + Math.random() * 90, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.05);
      og.gain.setValueAtTime(peak * 0.35, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(og).connect(master);
      osc.start(now);
      osc.stop(now + 0.08);
    }
    timer = window.setTimeout(pop, 90 + Math.random() * 240);
  }

  return {
    start() {
      if (running) return;
      if (!ctx && !build()) return;
      running = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      pop();
    },
    stop() {
      running = false;
      if (timer) { window.clearTimeout(timer); timer = null; }
    },
    pause() { if (timer) { window.clearTimeout(timer); timer = null; } },
    resume() { if (running && !timer) pop(); },
    destroy() {
      running = false;
      if (timer) { window.clearTimeout(timer); timer = null; }
      if (ctx) { ctx.close().catch(() => {}); ctx = null; }
    },
  };
}

function buildCard() {
  const card = document.createElement('article');
  card.className = 'id-streakcard';
  card.id = 'idStreakCard';
  card.setAttribute('aria-labelledby', 'idStreakTitle');

  card.innerHTML = `
    <div class="id-streakcard__scene" aria-hidden="true">
      <div class="id-streakcard__glow"></div>
      <div class="id-streakcard__badge">
        ${flameSvg()}
        <span class="id-streakcard__num" id="idStreakNum">0</span>
      </div>
      <div class="id-streakcard__embers"></div>
    </div>
    <div class="id-streakcard__content">
      <div class="id-streakcard__top">
        <span class="id-streakcard__kicker">✦ Year in Review · Streak</span>
        <button type="button" class="id-streakcard__sound" id="idStreakSound" aria-pressed="false">
          ${SOUND_ICON_OFF}${SOUND_ICON_ON}
          <span class="id-streakcard__sound-label">Crackle</span>
        </button>
      </div>
      <h3 class="id-streakcard__title" id="idStreakTitle">You started your streak!</h3>
      <p class="id-streakcard__copy" id="idStreakCopy">Keep the momentum up. Every small lesson keeps your flame alive.</p>
    </div>
  `;

  buildEmbers(card.querySelector('.id-streakcard__embers'));
  return card;
}

function setup() {
  if (document.getElementById('id-streakcard-style')) return;
  injectStyles();

  function ensureCard() {
    const profile = document.querySelector('.profile-page');
    if (!profile || document.getElementById('idStreakCard')) return;
    const welcome = profile.querySelector('.profile-welcome');
    if (!welcome) return;

    const card = buildCard();
    const anchor = document.getElementById('idTrophyLaunch')
      || document.getElementById('idFinaleLaunch')
      || welcome;
    anchor.insertAdjacentElement('afterend', card);

    const numberEl = card.querySelector('#idStreakNum');
    const titleEl = card.querySelector('#idStreakTitle');
    const copyEl = card.querySelector('#idStreakCopy');

    function syncStreak() {
      const raw = (document.querySelector('.stat-streak strong, .profile-stat-streak strong')?.textContent || '').trim();
      const match = raw.match(/(\d[\d,]*)/);
      const count = match ? parseInt(match[1].replace(/,/g, ''), 10) : 0;
      numberEl.textContent = String(count);
      numberEl.classList.toggle('is-small', String(count).length > 2);
      if (count <= 0) {
        titleEl.textContent = 'Light your first flame today';
        copyEl.textContent = 'One small lesson is all it takes. Your streak starts with today.';
      } else if (count === 1) {
        titleEl.textContent = 'You started your streak!';
        copyEl.textContent = 'Keep the momentum up. Every small lesson keeps your flame alive.';
      } else {
        titleEl.textContent = `Your flame has burned for ${count} days`;
        copyEl.textContent = 'Keep the momentum up. Every small lesson keeps your flame alive.';
      }
    }
    syncStreak();

    const observer = new MutationObserver(() => window.requestAnimationFrame(syncStreak));
    observer.observe(profile, { childList: true, subtree: true });

    const soundBtn = card.querySelector('#idStreakSound');
    const soundLabel = card.querySelector('.id-streakcard__sound-label');
    const crackle = createCrackle();
    let soundOn = false;
    let cardVisible = true;

    soundBtn.addEventListener('click', () => {
      soundOn = !soundOn;
      soundBtn.setAttribute('aria-pressed', String(soundOn));
      soundLabel.textContent = soundOn ? 'Crackle on' : 'Crackle';
      soundBtn.setAttribute('aria-label', soundOn ? 'Turn crackle sound off' : 'Turn crackle sound on');
      if (soundOn && cardVisible) crackle.start();
      else crackle.stop();
    });

    if ('IntersectionObserver' in window) {
      const visibility = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          cardVisible = entry.isIntersecting;
          card.classList.toggle('is-paused', !entry.isIntersecting);
          if (reducedMotion) return;
          if (cardVisible && soundOn) crackle.resume();
          else crackle.pause();
        });
      }, { threshold: 0.05 });
      visibility.observe(card);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) crackle.pause();
      else if (cardVisible && soundOn) crackle.resume();
    });
  }

  const root = document.getElementById('main') || document.body;
  const observer = new MutationObserver(() => window.requestAnimationFrame(ensureCard));
  observer.observe(root, { childList: true, subtree: true });
  ensureCard();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setup, { once: true });
} else {
  setup();
}
