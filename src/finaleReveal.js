const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles() {
  if (document.getElementById('id-finale-style')) return;
  const style = document.createElement('style');
  style.id = 'id-finale-style';
  style.textContent = `
    .id-finale-launch {
      width: 100%;
      margin: 0 0 18px;
      padding: 18px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      border: 0;
      border-radius: 20px;
      background: linear-gradient(130deg, #063d26, #0f2318 70%);
      color: #FFFFFF;
      text-align: left;
      cursor: pointer;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.18);
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-finale-launch:hover { box-shadow: 0 14px 32px rgba(15, 23, 42, 0.24); }
    .id-finale-launch:active { transform: scale(0.985); }
    .id-finale-launch:focus-visible { outline: 3px solid #f0ad28; outline-offset: 3px; }
    .id-finale-launch span { display: grid; gap: 3px; }
    .id-finale-launch strong { font-size: 18px; letter-spacing: -0.02em; }
    .id-finale-launch small { color: #d7f0de; font-size: 13px; }
    .id-finale-launch svg { width: 52px; height: 62px; flex: 0 0 auto; }

    .id-finale {
      position: fixed;
      inset: 0;
      z-index: 99980;
      display: none;
      place-items: center;
      overflow: hidden;
      background: radial-gradient(circle at 50% 38%, #0f5a33 0%, #063d26 46%, #041b11 100%);
      color: #FFFFFF;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
    }
    .id-finale.is-open { display: grid; }
    .id-finale__sparkles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
    .id-finale__sparkle {
      position: absolute;
      color: #ffe28a;
      font-size: 18px;
      opacity: 0.2;
      animation: idFinaleTwinkle 2.4s ease-in-out infinite;
    }
    @keyframes idFinaleTwinkle {
      0%, 100% { opacity: 0.2; transform: scale(0.8) rotate(0deg); }
      50% { opacity: 0.95; transform: scale(1.2) rotate(25deg); }
    }
    .id-finale__inner {
      position: relative;
      z-index: 1;
      width: min(420px, 92vw);
      max-height: 94dvh;
      display: grid;
      justify-items: center;
      text-align: center;
    }
    .id-finale__teaser { padding: 10px 0 4px; transition: opacity 260ms ease, transform 320ms cubic-bezier(0.22, 1, 0.36, 1); }
    .id-finale__teaser h2 { margin: 0 0 6px; font-size: clamp(22px, 6vw, 28px); letter-spacing: -0.03em; color: #FFFFFF; }
    .id-finale__teaser p { margin: 0; color: #bfe3cb; font-size: 14px; }
    .id-finale.is-open .id-finale__teaser.is-hidden { opacity: 0; transform: translateY(-12px); pointer-events: none; }

    .id-finale__stage {
      position: relative;
      width: min(300px, 74vw);
      aspect-ratio: 3 / 4;
      margin: 14px auto 0;
      perspective: 1100px;
    }
    .id-finale__glow {
      position: absolute;
      inset: -16%;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(240, 173, 40, 0.34) 0, transparent 66%);
      filter: blur(22px);
      opacity: 0;
      transition: opacity 520ms ease;
      pointer-events: none;
    }
    .id-finale__stage.is-open .id-finale__glow { opacity: 1; }
    .id-finale__reveal {
      position: absolute;
      inset: 8% 12% 4%;
      display: grid;
      place-items: center;
      border-radius: 999px 999px 18px 18px;
      background: linear-gradient(180deg, #123f29, #1b5a37);
      overflow: hidden;
    }
    .id-finale__mascot {
      width: 72%;
      filter: drop-shadow(0 10px 18px rgba(0, 0, 0, 0.28));
      transform: scale(0.2) rotate(-160deg);
      opacity: 0;
    }
    .id-finale__stage.is-open .id-finale__mascot {
      animation: idFinaleSpinIn 760ms cubic-bezier(0.34, 1.56, 0.64, 1) 180ms both;
    }
    @keyframes idFinaleSpinIn {
      from { transform: scale(0.2) rotate(-160deg); opacity: 0; }
      to { transform: scale(1) rotate(0deg); opacity: 1; }
    }
    .id-finale__door {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 50%;
      background: linear-gradient(160deg, #d9a441, #b08968 46%, #8a6246);
      border: 1px solid rgba(255, 255, 255, 0.24);
      box-shadow: inset 0 0 0 6px rgba(255, 255, 255, 0.16), 0 16px 34px rgba(0, 0, 0, 0.28);
      transition: transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 520ms ease;
      backface-visibility: hidden;
    }
    .id-finale__door::before {
      content: "";
      position: absolute;
      inset: 9%;
      border: 2px solid rgba(255, 255, 255, 0.32);
      border-radius: 999px 999px 10px 10px;
    }
    .id-finale__door--left { left: 0; border-radius: 999px 0 0 12px; transform-origin: left center; }
    .id-finale__door--right { right: 0; border-radius: 0 999px 12px 0; transform-origin: right center; }
    .id-finale__door--left::after,
    .id-finale__door--right::after {
      content: "";
      position: absolute;
      top: 52%;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #fff3cf;
      box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.28);
    }
    .id-finale__door--left::after { right: 10px; }
    .id-finale__door--right::after { left: 10px; }
    .id-finale__stage.is-open .id-finale__door--left { transform: translateX(-108%) rotateY(-22deg); }
    .id-finale__stage.is-open .id-finale__door--right { transform: translateX(108%) rotateY(22deg); }

    .id-finale__bubble {
      margin-top: 16px;
      padding: 11px 20px;
      border: 0;
      border-radius: 9999px;
      background: #ffe28a;
      color: #173126;
      font-weight: 800;
      font-size: 15px;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
      animation: idFinaleBubblePop 520ms cubic-bezier(0.34, 1.56, 0.64, 1) 420ms both;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), opacity 240ms ease;
    }
    .id-finale__bubble:active { transform: scale(0.97); }
    .id-finale__bubble:focus-visible { outline: 3px solid #FFFFFF; outline-offset: 3px; }
    .id-finale__bubble.is-hidden { opacity: 0; pointer-events: none; }
    @keyframes idFinaleBubblePop {
      0% { opacity: 0; transform: translateY(14px) scale(0.7); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    .id-finale__bubble-arrow { display: block; margin-bottom: 2px; font-size: 16px; animation: idFinaleNudge 1.1s ease-in-out infinite; }
    @keyframes idFinaleNudge {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-4px); }
    }

    .id-finale__card {
      position: absolute;
      z-index: 3;
      left: 50%;
      bottom: 0;
      width: min(420px, 94vw);
      padding: 20px 20px max(20px, env(safe-area-inset-bottom));
      border-radius: 24px 24px 0 0;
      background: #FFFFFF;
      color: #0F172A;
      box-shadow: 0 -18px 44px rgba(0, 0, 0, 0.32);
      transform: translate(-50%, 110%);
      opacity: 0;
      transition: transform 640ms cubic-bezier(0.34, 1.56, 0.64, 1) 260ms, opacity 320ms ease 260ms;
      text-align: left;
    }
    .id-finale__stage.is-open ~ .id-finale__card { transform: translate(-50%, 0); opacity: 1; }
    .id-finale__card-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 9999px;
      background: #fff1d2;
      color: #8a5a00;
      font-size: 12px;
      font-weight: 800;
    }
    .id-finale__card h3 { margin: 10px 0 4px; font-size: 24px; letter-spacing: -0.02em; }
    .id-finale__card p { margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.5; }
    .id-finale__card-actions { display: grid; gap: 8px; }
    .id-finale__share {
      width: 100%;
      min-height: 50px;
      border: 0;
      border-radius: 9999px;
      background: linear-gradient(130deg, #1b4332, #087a3b);
      color: #FFFFFF;
      font-weight: 800;
      font-size: 15px;
      cursor: pointer;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-finale__share:active { transform: scale(0.98); }
    .id-finale__share:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-finale__close {
      width: 100%;
      min-height: 44px;
      border: 0;
      background: transparent;
      color: #475569;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .id-finale__close:hover { color: #0F172A; text-decoration: underline; }
    .id-finale__close:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; border-radius: 8px; }

    @media (prefers-reduced-motion: reduce) {
      .id-finale-launch,
      .id-finale__door,
      .id-finale__teaser,
      .id-finale__card,
      .id-finale__glow { transition: none; }
      .id-finale__sparkle,
      .id-finale__bubble,
      .id-finale__bubble-arrow,
      .id-finale__stage.is-open .id-finale__mascot { animation: none; }
      .id-finale__stage.is-open .id-finale__mascot { transform: scale(1) rotate(0deg); opacity: 1; }
    }
  `;
  document.head.appendChild(style);
}

function mascotSvg() {
  return `<svg class="id-finale__mascot" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
    <circle cx="100" cy="104" r="74" fill="#ffe28a"/>
    <circle cx="100" cy="104" r="62" fill="#fff3cf"/>
    <path d="M64 104c0-22 14-38 36-38s36 16 36 38c0 18-12 34-36 34s-36-16-36-34Z" fill="#18a44f"/>
    <circle cx="86" cy="98" r="7" fill="#FFFFFF"/>
    <circle cx="114" cy="98" r="7" fill="#FFFFFF"/>
    <circle cx="87" cy="99" r="3.4" fill="#0F172A"/>
    <circle cx="115" cy="99" r="3.4" fill="#0F172A"/>
    <path d="M88 116c7 8 17 8 24 0" stroke="#0F172A" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M40 26 66 56M160 26 134 56" stroke="#f0ad28" stroke-width="8" stroke-linecap="round"/>
    <circle cx="100" cy="21" r="12" fill="#f0ad28" stroke="#b08968" stroke-width="4"/>
    <path d="M100 33v14" stroke="#b08968" stroke-width="6" stroke-linecap="round"/>
  </svg>`;
}

function build() {
  injectStyles();

  const overlay = document.createElement('div');
  overlay.className = 'id-finale';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'idFinaleTitle');
  overlay.innerHTML = `
    <div class="id-finale__sparkles" aria-hidden="true"></div>
    <div class="id-finale__inner">
      <div class="id-finale__teaser" id="idFinaleTeaser">
        <h2 id="idFinaleTitle">Ready for the grand finale?</h2>
        <p>Your year of language and culture is ready to shine.</p>
      </div>
      <div class="id-finale__stage" id="idFinaleStage" aria-hidden="true">
        <div class="id-finale__glow"></div>
        <div class="id-finale__reveal">${mascotSvg()}</div>
        <div class="id-finale__door id-finale__door--left"></div>
        <div class="id-finale__door id-finale__door--right"></div>
      </div>
      <button class="id-finale__bubble" type="button" id="idFinaleBubble">
        <span class="id-finale__bubble-arrow" aria-hidden="true">↑</span>
        Swipe up to see!
      </button>
      <div class="id-finale__card" id="idFinaleCard">
        <span class="id-finale__card-badge">✦ Year in Review</span>
        <h3 id="idFinaleCardTitle">Language Keeper</h3>
        <p id="idFinaleCardCopy">You kept showing up for your language this year. Keep the streak going!</p>
        <div class="id-finale__card-actions">
          <button class="id-finale__share" type="button" id="idFinaleShare">Share your achievement</button>
          <button class="id-finale__close" type="button" id="idFinaleClose">Close</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const sparkles = overlay.querySelector('.id-finale__sparkles');
  for (let i = 0; i < 16; i += 1) {
    const sparkle = document.createElement('span');
    sparkle.className = 'id-finale__sparkle';
    sparkle.textContent = i % 3 === 0 ? '✦' : '•';
    sparkle.style.left = `${6 + Math.random() * 88}%`;
    sparkle.style.top = `${6 + Math.random() * 88}%`;
    sparkle.style.animationDelay = `${(Math.random() * 2).toFixed(2)}s`;
    sparkle.style.fontSize = `${12 + Math.random() * 12}px`;
    sparkles.appendChild(sparkle);
  }

  const teaser = overlay.querySelector('#idFinaleTeaser');
  const stage = overlay.querySelector('#idFinaleStage');
  const bubble = overlay.querySelector('#idFinaleBubble');
  const card = overlay.querySelector('#idFinaleCard');
  const cardTitle = overlay.querySelector('#idFinaleCardTitle');
  const cardCopy = overlay.querySelector('#idFinaleCardCopy');
  const shareButton = overlay.querySelector('#idFinaleShare');
  const closeButton = overlay.querySelector('#idFinaleClose');
  let revealed = false;
  let lastFocus = null;
  let touchStartY = 0;

  function fillCard() {
    const streak = document.querySelector('.stat-streak strong')?.textContent?.trim() || '';
    if (streak) {
      cardTitle.textContent = 'Streak Star';
      cardCopy.textContent = `You built a ${streak.toLowerCase()} of learning this year. Keep the streak going!`;
    } else {
      cardTitle.textContent = 'Language Keeper';
      cardCopy.textContent = 'You kept showing up for your language this year. Keep the streak going!';
    }
  }

  function reveal() {
    if (revealed) return;
    revealed = true;
    fillCard();
    teaser.classList.add('is-hidden');
    bubble.classList.add('is-hidden');
    stage.classList.add('is-open');
    window.setTimeout(() => closeButton?.focus(), reducedMotion ? 0 : 640);
  }

  function open(trigger) {
    lastFocus = trigger || document.activeElement;
    revealed = false;
    teaser.classList.remove('is-hidden');
    bubble.classList.remove('is-hidden');
    stage.classList.remove('is-open');
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => bubble.focus(), reducedMotion ? 0 : 460);
  }

  function close() {
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
    lastFocus?.focus?.();
  }

  bubble.addEventListener('click', reveal);
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') close();
    if ((event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') && !revealed && document.activeElement === bubble) {
      event.preventDefault();
      reveal();
    }
  });

  overlay.addEventListener('touchstart', (event) => {
    touchStartY = event.touches[0].clientY;
  }, { passive: true });
  overlay.addEventListener('touchend', (event) => {
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (dy < -50) reveal();
  });
  overlay.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') return;
    touchStartY = event.clientY;
  });
  overlay.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') return;
    if (event.clientY - touchStartY < -60) reveal();
  });
  overlay.addEventListener('wheel', (event) => {
    if (overlay.classList.contains('is-open') && !revealed && event.deltaY > 24) reveal();
  }, { passive: true });

  shareButton.addEventListener('click', async () => {
    const title = cardTitle.textContent;
    const text = `${title} — ${cardCopy.textContent}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My Idilewa Year in Review', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      shareButton.textContent = 'Copied to clipboard!';
      window.setTimeout(() => { shareButton.textContent = 'Share your achievement'; }, 2400);
    } catch (error) {
      shareButton.textContent = 'Keep shining!';
      window.setTimeout(() => { shareButton.textContent = 'Share your achievement'; }, 2000);
    }
  });

  return { open };
}

function setup() {
  if (document.getElementById('id-finale-style')) return;
  const overlay = build();

  function ensureLaunch() {
    const profile = document.querySelector('.profile-page');
    if (!profile || document.getElementById('idFinaleLaunch')) return;
    const welcome = profile.querySelector('.profile-welcome');
    if (!welcome) return;
    const button = document.createElement('button');
    button.id = 'idFinaleLaunch';
    button.type = 'button';
    button.className = 'id-finale-launch';
    button.innerHTML = `
      <span>
        <strong>Ready for the grand finale?</strong>
        <small>Open your Year in Review</small>
      </span>
      <svg viewBox="0 0 52 62" aria-hidden="true" focusable="false">
        <path d="M4 62V26a22 22 0 0 1 44 0v36Z" fill="#f0ad28"/>
        <path d="M9 62V27a17 17 0 0 1 34 0v35Z" fill="#1b4332"/>
        <path d="M26 10v52" stroke="#ffe28a" stroke-width="2.5"/>
        <circle cx="21" cy="38" r="2.4" fill="#ffe28a"/>
        <circle cx="31" cy="38" r="2.4" fill="#ffe28a"/>
      </svg>
    `;
    button.addEventListener('click', () => overlay.open(button));
    welcome.insertAdjacentElement('afterend', button);
  }

  const root = document.getElementById('main') || document.body;
  const observer = new MutationObserver(() => window.requestAnimationFrame(ensureLaunch));
  observer.observe(root, { childList: true, subtree: true });
  ensureLaunch();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setup, { once: true });
} else {
  setup();
}
