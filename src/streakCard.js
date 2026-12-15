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
      height: 190px;
      overflow: hidden;
      background: linear-gradient(180deg, #241812 0%, #3a2317 46%, #5a3318 82%, #3d2413 100%);
    }
    .id-streakcard__warmth {
      position: absolute;
      inset: -30% -10% -20%;
      background: radial-gradient(circle at 72% 78%, rgba(255, 176, 66, 0.5) 0%, rgba(255, 140, 40, 0.18) 30%, transparent 62%);
      animation: idStreakWarmth 3.4s ease-in-out infinite alternate;
      pointer-events: none;
    }
    @keyframes idStreakWarmth {
      0% { opacity: 0.72; transform: scale(0.98); }
      100% { opacity: 1; transform: scale(1.04); }
    }
    .id-streakcard__sky {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .id-streakcard__star {
      position: absolute;
      color: #f7d9a0;
      opacity: 0.45;
      animation: idStreakStar 3.6s ease-in-out infinite;
    }
    @keyframes idStreakStar {
      0%, 100% { opacity: 0.25; transform: scale(0.85); }
      50% { opacity: 0.85; transform: scale(1.1); }
    }
    .id-streakcard__ground {
      position: absolute;
      left: -10%;
      right: -10%;
      bottom: -34px;
      height: 92px;
      border-radius: 50%;
      background: radial-gradient(ellipse at 60% 30%, #6e4020 0%, #3a2112 66%, #24140b 100%);
    }
    .id-streakcard__mascot {
      position: absolute;
      left: 30%;
      bottom: 22px;
      width: 96px;
      transform-origin: 50% 100%;
      animation: idStreakBreathe 3.2s ease-in-out infinite;
    }
    @keyframes idStreakBreathe {
      0%, 100% { transform: translateY(0) rotate(-0.8deg); }
      50% { transform: translateY(-2px) rotate(0.8deg); }
    }
    .id-streakcard__fire {
      position: absolute;
      right: 15%;
      bottom: 18px;
      width: 72px;
      height: 92px;
      transform-origin: 50% 100%;
      animation: idStreakFireSway 2.2s ease-in-out infinite alternate;
    }
    @keyframes idStreakFireSway {
      0% { transform: scale(1) rotate(-1deg); }
      100% { transform: scale(1.03, 1.02) rotate(1deg); }
    }
    .id-streakcard__fire svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .id-flame { transform-box: fill-box; transform-origin: 50% 100%; }
    .id-flame--back {
      animation: idStreakFlame 1.05s ease-in-out infinite alternate;
    }
    .id-flame--mid {
      animation: idStreakFlame 0.82s ease-in-out infinite alternate-reverse;
    }
    .id-flame--front {
      animation: idStreakFlame 0.66s ease-in-out infinite alternate;
      animation-delay: -0.2s;
    }
    @keyframes idStreakFlame {
      0% { transform: scale(1, 1) skewX(-4deg) rotate(-2deg); }
      40% { transform: scale(0.94, 1.12) skewX(2deg) rotate(1deg); }
      100% { transform: scale(1.06, 0.92) skewX(5deg) rotate(3deg); }
    }
    .id-streakcard__logs {
      position: absolute;
      left: 4px;
      right: 4px;
      bottom: 0;
      height: 26px;
    }
    .id-streakcard__embers {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .id-streakcard__ember {
      position: absolute;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: radial-gradient(circle, #ffe7b0 0%, #ff9d2e 65%, transparent 72%);
      box-shadow: 0 0 6px 2px rgba(255, 150, 40, 0.55);
      bottom: 46px;
      left: 62%;
      opacity: 0;
      animation: idStreakEmber var(--dur, 3.4s) linear infinite;
      animation-delay: var(--delay, 0s);
    }
    @keyframes idStreakEmber {
      0% { opacity: 0; transform: translate(0, 0) scale(0.7); }
      12% { opacity: 0.95; }
      55% { opacity: 0.7; transform: translate(calc(var(--drift, 16px) * 0.6), -52px) scale(1); }
      100% { opacity: 0; transform: translate(var(--drift, 16px), -110px) scale(0.4); }
    }
    .id-streakcard.is-paused * { animation-play-state: paused !important; }

    .id-streakcard__content { padding: 18px 20px 20px; }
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
    .id-streakcard__row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
      margin-top: 10px;
    }
    .id-streakcard__row h3 { margin: 0 0 4px; font-size: 20px; letter-spacing: -0.02em; color: #0F172A; }
    .id-streakcard__row p { margin: 0; color: #475569; font-size: 13.5px; line-height: 1.5; }
    .id-streakcard__count {
      flex: 0 0 auto;
      min-width: 76px;
      padding: 10px 12px;
      display: grid;
      justify-items: center;
      gap: 1px;
      border-radius: 16px;
      background: linear-gradient(160deg, #fff3d6, #ffe2a8);
      border: 1px solid rgba(176, 119, 10, 0.22);
      text-align: center;
    }
    .id-streakcard__count strong {
      font-size: 30px;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: #3b2a05;
      letter-spacing: -0.02em;
    }
    .id-streakcard__count span { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #8a5a00; }

    @media (prefers-reduced-motion: reduce) {
      .id-streakcard__warmth,
      .id-streakcard__star,
      .id-streakcard__mascot,
      .id-streakcard__fire,
      .id-flame,
      .id-streakcard__ember { animation: none !important; }
      .id-streakcard__ember { opacity: 0.7; }
    }
    @media (max-width: 380px) {
      .id-streakcard__mascot { left: 22%; width: 86px; }
    }
  `;
  document.head.appendChild(style);
}

function mascotSvg() {
  return `<svg viewBox="0 0 120 128" aria-hidden="true" focusable="false" style="width:100%;height:auto;display:block;filter:drop-shadow(0 10px 12px rgba(0,0,0,0.32))">
    <path d="M16 122c2-38 10-58 30-66 5-2 11-3 17-3s12 1 17 3c20 8 28 28 30 66Z" fill="#b08968"/>
    <path d="M22 122c2-8 5-15 9-21 8 5 17 7 26 7 3 0 6 0 9-1 11-2 21-6 28-12 2 8 4 17 5 27Z" fill="#946b4a"/>
    <path d="M60 22c-17 0-29 12-29 31 0 17 12 30 29 30s29-13 29-30c0-19-12-31-29-31Z" fill="#c79c77"/>
    <path d="M36 44c4-14 12-22 24-22s20 8 24 22c-8-6-15-9-24-9s-16 3-24 9Z" fill="#d8b591"/>
    <ellipse cx="60" cy="60" rx="21" ry="19" fill="#4a2c17"/>
    <circle cx="50" cy="58" r="8" fill="#FFFFFF"/>
    <circle cx="70" cy="58" r="8" fill="#FFFFFF"/>
    <circle cx="51" cy="59" r="4.2" fill="#0F172A"/>
    <circle cx="71" cy="59" r="4.2" fill="#0F172A"/>
    <circle cx="52.5" cy="57.5" r="1.4" fill="#FFFFFF"/>
    <circle cx="72.5" cy="57.5" r="1.4" fill="#FFFFFF"/>
    <path d="M56 68l4 5 4-5Z" fill="#f0ad28"/>
    <path d="M60 73c-4 0-7 2-8 4M60 73c4 0 7 2 8 4" stroke="#fff3cf" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M42 108c6 4 12 6 18 6s12-2 18-6" stroke="#8a6246" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`;
}

function fireSvg() {
  return `<svg viewBox="0 0 72 92" aria-hidden="true" focusable="false">
    <path class="id-flame id-flame--back" d="M36 8c10 14 24 24 24 44 0 16-11 28-24 28S12 68 12 52C12 34 28 26 36 8Z" fill="#ff8a1f"/>
    <path class="id-flame id-flame--mid" d="M36 24c6 10 16 17 16 31 0 11-7 19-16 19s-16-8-16-19c0-13 10-20 16-31Z" fill="#ffb347"/>
    <path class="id-flame id-flame--front" d="M36 42c4 6 9 10 9 18 0 7-4 11-9 11s-9-4-9-11c0-8 5-12 9-18Z" fill="#ffe28a"/>
    <rect x="4" y="72" width="64" height="12" rx="6" transform="rotate(-8 36 78)" fill="#6b4426"/>
    <rect x="4" y="74" width="64" height="12" rx="6" transform="rotate(9 36 80)" fill="#54331c"/>
  </svg>`;
}

function buildCard() {
  const card = document.createElement('article');
  card.className = 'id-streakcard';
  card.id = 'idStreakCard';
  card.setAttribute('aria-labelledby', 'idStreakTitle');

  const stars = [
    { left: '12%', top: '18%', size: 10, delay: '0s' },
    { left: '28%', top: '10%', size: 7, delay: '1.1s' },
    { left: '48%', top: '20%', size: 8, delay: '0.4s' },
    { left: '64%', top: '8%', size: 9, delay: '1.8s' },
    { left: '86%', top: '16%', size: 7, delay: '0.8s' },
    { left: '8%', top: '48%', size: 6, delay: '2.2s' },
  ];

  card.innerHTML = `
    <div class="id-streakcard__scene" aria-hidden="true">
      <div class="id-streakcard__warmth"></div>
      <div class="id-streakcard__sky">
        ${stars.map((s) => `<span class="id-streakcard__star" style="left:${s.left};top:${s.top};font-size:${s.size}px;animation-delay:${s.delay}">✦</span>`).join('')}
      </div>
      <div class="id-streakcard__ground"></div>
      <div class="id-streakcard__mascot">${mascotSvg()}</div>
      <div class="id-streakcard__fire">${fireSvg()}</div>
      <div class="id-streakcard__embers"></div>
    </div>
    <div class="id-streakcard__content">
      <span class="id-streakcard__kicker">✦ Year in Review · Streak</span>
      <div class="id-streakcard__row">
        <div>
          <h3 id="idStreakTitle">You kept the fire going</h3>
          <p id="idStreakCopy">Every day you came back, your words grew warmer. Keep the fire burning.</p>
        </div>
        <div class="id-streakcard__count">
          <strong id="idStreakNum">0</strong>
          <span id="idStreakLabel">days</span>
        </div>
      </div>
    </div>
  `;

  const emberLayer = card.querySelector('.id-streakcard__embers');
  for (let i = 0; i < 12; i += 1) {
    const ember = document.createElement('span');
    ember.className = 'id-streakcard__ember';
    ember.style.left = `${55 + Math.random() * 16}%`;
    ember.style.setProperty('--dur', `${(2.6 + Math.random() * 2).toFixed(2)}s`);
    ember.style.setProperty('--delay', `${(Math.random() * 3.4).toFixed(2)}s`);
    ember.style.setProperty('--drift', `${(-22 + Math.random() * 44).toFixed(0)}px`);
    ember.style.width = `${3 + Math.random() * 3}px`;
    ember.style.height = ember.style.width;
    emberLayer.appendChild(ember);
  }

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
    const labelEl = card.querySelector('#idStreakLabel');
    const copyEl = card.querySelector('#idStreakCopy');

    function syncStreak() {
      const raw = (document.querySelector('.stat-streak strong, .profile-stat-streak strong')?.textContent || '').trim();
      const match = raw.match(/(\d[\d,]*)/);
      const count = match ? parseInt(match[1].replace(/,/g, ''), 10) : 0;
      numberEl.textContent = String(count);
      labelEl.textContent = count === 1 ? 'day' : 'days';
      copyEl.textContent = count > 0
        ? 'Every day you came back, your words grew warmer. Keep the fire burning.'
        : 'Light the fire today. One small lesson is all it takes.';
    }
    syncStreak();

    const observer = new MutationObserver(() => window.requestAnimationFrame(syncStreak));
    observer.observe(profile, { childList: true, subtree: true });

    if ('IntersectionObserver' in window && !reducedMotion) {
      const visibility = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          card.classList.toggle('is-paused', !entry.isIntersecting);
        });
      }, { threshold: 0.05 });
      visibility.observe(card);
    }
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
