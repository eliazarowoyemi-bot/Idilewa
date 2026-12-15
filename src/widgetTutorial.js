const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STEPS = [
  'Press and hold anywhere on your home screen.',
  'Tap the "+" button in the top left corner.',
  'Find "Ìdíléwa" and tap Add to Home Screen.',
];

const TILES = [
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
  { tone: '#d6e8fa', mark: '' },
];

function injectStyles() {
  if (document.getElementById('id-widget-tutorial-style')) return;
  const style = document.createElement('style');
  style.id = 'id-widget-tutorial-style';
  style.textContent = `
    .id-widget-launch {
      position: fixed;
      z-index: 9000;
      left: max(16px, env(safe-area-inset-left));
      bottom: max(18px, calc(env(safe-area-inset-bottom) + 14px));
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 52px;
      padding: 0 18px;
      border: 1px solid rgba(27, 67, 50, 0.22);
      border-radius: 9999px;
      background: #FFFFFF;
      color: #1b4332;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      font-weight: 800;
      font-size: 14px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 26px rgba(15, 23, 42, 0.14);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-widget-launch:hover { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 12px 30px rgba(15, 23, 42, 0.2); }
    .id-widget-launch:active { transform: scale(0.98); }
    .id-widget-launch:focus-visible { outline: 3px solid #b08968; outline-offset: 3px; }
    .id-widget-launch svg { width: 18px; height: 18px; }

    .id-widget-overlay {
      position: fixed;
      inset: 0;
      z-index: 9400;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgba(15, 23, 42, 0.46);
      opacity: 0;
      visibility: hidden;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 260ms;
    }
    .id-widget-overlay.is-open {
      opacity: 1;
      visibility: visible;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-modal {
      position: relative;
      width: min(430px, 100%);
      max-height: 94dvh;
      overflow-y: auto;
      padding: 22px 20px max(20px, env(safe-area-inset-bottom));
      border-radius: 28px;
      background: #F7FAFE;
      color: #0F172A;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      box-shadow: 0 24px 70px rgba(15, 23, 42, 0.28);
      transform: translateY(22px) scale(0.96);
      opacity: 0;
      transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-overlay.is-open .id-widget-modal { transform: translateY(0) scale(1); opacity: 1; }
    .id-widget-close {
      position: absolute;
      top: 14px;
      right: 14px;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: #475569;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-widget-close:hover { background: rgba(15, 23, 42, 0.06); }
    .id-widget-close:active { transform: scale(0.98); }
    .id-widget-close:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-widget-close svg { width: 20px; height: 20px; }

    .id-widget-stage {
      position: relative;
      display: grid;
      place-items: center;
      padding: 4px 0 8px;
      min-height: 206px;
    }
    .id-widget-stage::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 4px;
      width: 76%;
      height: 46px;
      transform: translateX(-50%);
      background: linear-gradient(180deg, rgba(247, 250, 254, 0) 0%, #F7FAFE 88%);
      pointer-events: none;
    }
    .id-widget-phone {
      position: relative;
      width: 168px;
      height: 196px;
      padding: 5px;
      border-radius: 26px 26px 10px 10px;
      background: linear-gradient(160deg, #56b9f2 0%, #7ccaf5 55%, #a6dcfa 100%);
      box-shadow: 0 14px 26px rgba(59, 130, 246, 0.2);
      overflow: hidden;
    }
    .id-widget-phone__screen {
      position: relative;
      width: 100%;
      height: 100%;
      padding: 10px 12px 0;
      border-radius: 21px 21px 6px 6px;
      background: linear-gradient(180deg, #eaf5fd 0%, #f4faff 100%);
      overflow: hidden;
    }
    .id-widget-phone__status {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
      font-size: 7px;
      font-weight: 800;
      color: #16324a;
    }
    .id-widget-phone__island {
      width: 36px;
      height: 9px;
      border-radius: 999px;
      background: #0f172a;
    }
    .id-widget-phone__top {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 9px;
    }
    .id-widget-phone__edit {
      padding: 2px 7px;
      border-radius: 999px;
      background: #FFFFFF;
      color: #2f8fd8;
      font-size: 7px;
      font-weight: 800;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12);
      opacity: 0;
      transform: translateY(-3px) scale(0.8);
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-phone__bar {
      flex: 1;
      height: 8px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.62);
    }
    .id-widget-phone.is-editing .id-widget-phone__edit { opacity: 1; transform: translateY(0) scale(1); }

    .id-widget-phone__plus {
      position: absolute;
      top: 30px;
      left: 10px;
      z-index: 3;
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      background: #FFFFFF;
      color: #1b4332;
      font-size: 16px;
      font-weight: 800;
      line-height: 1;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16);
      opacity: 0;
      transform: scale(0.7);
      transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-phone.is-editing .id-widget-phone__plus { opacity: 1; transform: scale(1); }
    .id-widget-modal[data-step="2"] .id-widget-phone__plus {
      animation: idWidgetPlusPulse 1.25s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes idWidgetPlusPulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(27, 67, 50, 0.42), 0 2px 6px rgba(15, 23, 42, 0.16); transform: scale(1); }
      45% { box-shadow: 0 0 0 9px rgba(27, 67, 50, 0), 0 2px 6px rgba(15, 23, 42, 0.16); transform: scale(1.12); }
      70% { box-shadow: 0 0 0 0 rgba(27, 67, 50, 0), 0 2px 6px rgba(15, 23, 42, 0.16); transform: scale(1); }
    }

    .id-widget-phone__grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 9px 12px;
      padding-top: 8px;
    }
    .id-widget-tile {
      position: relative;
      aspect-ratio: 1;
      border-radius: 9px;
      background: var(--tone, #d6e8fa);
      transform-origin: 50% 50%;
      transition: background-color 300ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-phone.is-editing .id-widget-tile {
      animation: idWidgetJiggle 0.34s ease-in-out infinite alternate;
      animation-delay: var(--jiggle-delay, 0s);
    }
    @keyframes idWidgetJiggle {
      0% { transform: rotate(-1.5deg) translateY(0); }
      100% { transform: rotate(1.5deg) translateY(-0.5px); }
    }
    .id-widget-tile__minus {
      position: absolute;
      top: -4px;
      left: -4px;
      display: grid;
      place-items: center;
      width: 11px;
      height: 11px;
      border-radius: 999px;
      background: #FFFFFF;
      color: #16324a;
      font-size: 8px;
      font-weight: 800;
      line-height: 1;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.2);
      opacity: 0;
      transform: scale(0.4);
      transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
      transition-delay: var(--badge-delay, 0s);
    }
    .id-widget-phone.is-editing .id-widget-tile__minus { opacity: 1; transform: scale(1); }
    .id-widget-tile--app {
      display: grid;
      place-items: center;
      background: linear-gradient(160deg, #1b4332 0%, #2b7a55 100%);
      color: #FFFFFF;
      font-size: 13px;
      font-weight: 800;
      letter-spacing: -0.02em;
      opacity: 0;
      transform: scale(0.6);
      transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1), transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms ease;
    }
    .id-widget-modal[data-step="3"] .id-widget-tile--app {
      opacity: 1;
      transform: scale(1);
      box-shadow: 0 0 0 3px rgba(27, 67, 50, 0.22), 0 6px 12px rgba(27, 67, 50, 0.28);
    }
    .id-widget-tile--app::after {
      content: 'Ìdíléwa';
      position: absolute;
      left: 50%;
      top: calc(100% + 2px);
      transform: translateX(-50%);
      white-space: nowrap;
      font-size: 6px;
      font-weight: 800;
      color: #16324a;
    }

    .id-widget-modal h2 {
      margin: 8px 0 6px;
      text-align: center;
      font-size: 22px;
      line-height: 1.22;
      letter-spacing: -0.02em;
      color: #0F172A;
    }
    .id-widget-modal__sub {
      margin: 0 0 14px;
      text-align: center;
      font-size: 13px;
      line-height: 1.5;
      color: #475569;
    }
    .id-widget-steps {
      display: grid;
      gap: 8px;
      margin: 0 0 14px;
      padding: 0;
      list-style: none;
    }
    .id-widget-step {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 8px 14px;
      border-radius: 14px;
      background: #F3F4F6;
      border: 1px solid rgba(15, 23, 42, 0.06);
      transition: background-color 300ms cubic-bezier(0.22, 1, 0.36, 1), border-color 300ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-widget-step strong {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      flex: 0 0 auto;
      border-radius: 10px;
      background: #FFFFFF;
      color: #0F172A;
      font-size: 17px;
      font-weight: 800;
      transition: background-color 300ms ease, color 300ms ease;
    }
    .id-widget-step span { font-size: 13.5px; font-weight: 700; line-height: 1.35; color: #334155; }
    .id-widget-step.is-active {
      background: #E7F1EC;
      border-color: rgba(27, 67, 50, 0.3);
      transform: translateY(-1px);
    }
    .id-widget-step.is-active strong { background: #1b4332; color: #FFFFFF; }
    .id-widget-step.is-active span { color: #0F172A; }

    .id-widget-done {
      display: block;
      width: 100%;
      min-height: 50px;
      border: 0;
      border-radius: 14px;
      background: #1b4332;
      color: #FFFFFF;
      font: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-widget-done:hover { background: #143528; }
    .id-widget-done:active { transform: scale(0.98); }
    .id-widget-done:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }

    @media (max-width: 640px) {
      .id-widget-launch { font-size: 13px; padding: 0 14px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .id-widget-launch,
      .id-widget-overlay,
      .id-widget-modal,
      .id-widget-close,
      .id-widget-phone__edit,
      .id-widget-phone__plus,
      .id-widget-tile,
      .id-widget-tile__minus,
      .id-widget-tile--app,
      .id-widget-step,
      .id-widget-done { transition: none !important; animation: none !important; }
      .id-widget-phone.is-editing .id-widget-tile { animation: none !important; }
      .id-widget-modal[data-step="2"] .id-widget-phone__plus { animation: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function stepRow(text, index) {
  return `<li class="id-widget-step" data-step-row="${index + 1}">
    <strong>${index + 1}</strong>
    <span>${text}</span>
  </li>`;
}

function buildLauncher() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'id-widget-launch';
  button.id = 'idWidgetLaunch';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'idWidgetModal');
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18.5h2"/><path d="M12 8.5v5M9.5 11h5"/></svg>Add to phone';
  return button;
}

function buildOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'id-widget-overlay';
  overlay.id = 'idWidgetOverlay';
  overlay.innerHTML = `
    <section class="id-widget-modal" id="idWidgetModal" role="dialog" aria-modal="true" aria-labelledby="idWidgetTitle" aria-describedby="idWidgetSub" data-step="0" tabindex="-1">
      <button class="id-widget-close" type="button" aria-label="Close tutorial" data-widget-close>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
      <div class="id-widget-stage" aria-hidden="true">
        <div class="id-widget-phone">
          <div class="id-widget-phone__screen">
            <div class="id-widget-phone__status">
              <span>9:41</span>
              <span class="id-widget-phone__island"></span>
              <span>100%</span>
            </div>
            <div class="id-widget-phone__top">
              <span class="id-widget-phone__edit">Edit</span>
              <span class="id-widget-phone__bar"></span>
            </div>
            <span class="id-widget-phone__plus">+</span>
            <div class="id-widget-phone__grid">
              ${TILES.map((tile, i) => `<span class="id-widget-tile" style="--tone:${tile.tone};--jiggle-delay:${(i % 3) * 0.05}s;--badge-delay:${(i * 0.025).toFixed(2)}s"></span>`).join('')}
            </div>
          </div>
        </div>
      </div>
      <h2 id="idWidgetTitle">Here's how you can add Idilewa</h2>
      <p class="id-widget-modal__sub" id="idWidgetSub">You'll add the shortcut from your phone's home screen. It takes about ten seconds.</p>
      <ol class="id-widget-steps" aria-label="Steps to add Idilewa to your home screen">
        ${STEPS.map(stepRow).join('')}
      </ol>
      <button class="id-widget-done" type="button" data-widget-done>Done</button>
    </section>
  `;
  return overlay;
}

function boot() {
  if (document.getElementById('idWidgetLaunch')) return;
  injectStyles();

  const launcher = buildLauncher();
  const overlay = buildOverlay();
  document.body.append(launcher, overlay);

  const modal = overlay.querySelector('#idWidgetModal');
  const phone = overlay.querySelector('.id-widget-phone');
  const steps = [...overlay.querySelectorAll('.id-widget-step')];
  const done = overlay.querySelector('[data-widget-done]');
  const closeBtn = overlay.querySelector('[data-widget-close]');

  // Put the Idilewa tile in the second row, middle column.
  const grid = phone.querySelector('.id-widget-phone__grid');
  const appTile = document.createElement('span');
  appTile.className = 'id-widget-tile id-widget-tile--app';
  appTile.textContent = 'Ì';
  const appMinus = document.createElement('span');
  appMinus.className = 'id-widget-tile__minus';
  appMinus.textContent = '−';
  appTile.appendChild(appMinus);
  const anchorTile = grid.children[4];
  grid.replaceChild(appTile, anchorTile);

  let timer = null;
  let currentStep = 0;
  const STEP_MS = 2600;

  function setStep(step) {
    currentStep = step;
    modal.dataset.step = String(step);
    steps.forEach((row, i) => row.classList.toggle('is-active', i === step - 1));
  }

  function startLoop() {
    stopLoop();
    if (reducedMotion) {
      modal.dataset.step = '3';
      phone.classList.add('is-editing');
      steps.forEach((row) => row.classList.remove('is-active'));
      return;
    }
    setStep(1);
    timer = window.setInterval(() => {
      currentStep = currentStep >= 3 ? 1 : currentStep + 1;
      setStep(currentStep);
    }, STEP_MS);
  }

  function stopLoop() {
    if (timer) { window.clearInterval(timer); timer = null; }
  }

  let lastFocus = null;

  function open() {
    lastFocus = document.activeElement;
    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    phone.classList.add('is-editing');
    startLoop();
    window.setTimeout(() => {
      (reducedMotion ? closeBtn : done).focus();
    }, reducedMotion ? 0 : 120);
  }

  function close() {
    stopLoop();
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    else launcher.focus();
  }

  overlay.setAttribute('aria-hidden', 'true');
  launcher.addEventListener('click', open);
  done.addEventListener('click', close);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      const focusable = [closeBtn, done];
      const index = focusable.indexOf(document.activeElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && index === focusable.length - 1) {
        event.preventDefault();
        focusable[0].focus();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (overlay.classList.contains('is-open')) startLoop();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
