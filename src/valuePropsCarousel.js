const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SLIDES = [
  {
    label: 'Step by step',
    metric: 20,
    unit: 'stages',
    behindTop: '4 modules',
    behindBack: 'Ages 3 to 18',
    heading: 'A path that meets you where you are',
    copy: 'Every language path has 20 small stages across four modules. Choose your level and move one step at a time.',
  },
  {
    label: 'Our languages',
    metric: 4,
    unit: 'languages',
    behindTop: 'Igbo · Hausa',
    behindBack: 'Kiswahili too',
    heading: 'Built for our languages and stories',
    copy: 'Learn greetings, family words and everyday phrases with sound, culture and reviewed examples.',
  },
  {
    label: 'Every day',
    metric: 5,
    unit: 'min a day',
    behindTop: 'Streaks that grow',
    behindBack: 'Progress saved',
    heading: 'Made for busy families',
    copy: 'Short lessons fit around school and work. Progress saves on this device, or syncs when you sign in.',
  },
];

function injectStyles() {
  if (document.getElementById('id-vp-style')) return;
  const style = document.createElement('style');
  style.id = 'id-vp-style';
  style.textContent = `
    .id-vp-entry {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0 0 18px;
      padding: 14px 16px;
      border-radius: 20px;
      background: #FFFFFF;
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(15, 23, 42, 0.04);
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
    }
    .id-vp-entry__icon {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      flex: 0 0 auto;
      border-radius: 16px;
      background: #EFF4F0;
    }
    .id-vp-entry__icon svg { width: 34px; height: 34px; display: block; }
    .id-vp-entry__copy { flex: 1; min-width: 0; }
    .id-vp-entry__copy strong {
      display: block;
      font-size: 15px;
      letter-spacing: -0.01em;
      color: #0F172A;
    }
    .id-vp-entry__copy span {
      display: block;
      margin-top: 2px;
      font-size: 12.5px;
      line-height: 1.4;
      color: #475569;
    }
    .id-vp-entry__btn {
      flex: 0 0 auto;
      min-height: 44px;
      padding: 0 16px;
      border: 1px solid rgba(27, 67, 50, 0.22);
      border-radius: 9999px;
      background: #FFFFFF;
      color: #1b4332;
      font: inherit;
      font-size: 13.5px;
      font-weight: 800;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-vp-entry__btn:hover { background: #F3F4F6; }
    .id-vp-entry__btn:active { transform: scale(0.98); }
    .id-vp-entry__btn:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }
    @media (max-width: 460px) {
      .id-vp-entry { flex-wrap: wrap; }
      .id-vp-entry__copy { min-width: calc(100% - 64px); }
      .id-vp-entry__btn { width: 100%; }
    }

    .id-vp {
      position: fixed;
      inset: 0;
      z-index: 9800;
      display: grid;
      place-items: center;
      padding: 14px;
      background: rgba(15, 23, 42, 0.42);
      opacity: 0;
      visibility: hidden;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 260ms;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      -webkit-tap-highlight-color: transparent;
    }
    .id-vp.is-open {
      opacity: 1;
      visibility: visible;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-vp__backdrop { position: absolute; inset: 0; }
    .id-vp__sheet {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      width: min(430px, 100%);
      height: min(610px, 90dvh);
      border-radius: 34px;
      background: linear-gradient(180deg, #F1F0EF 0%, #F5F4F3 55%, #F8F7F6 100%);
      color: #0F172A;
      box-shadow: 0 26px 70px rgba(15, 23, 42, 0.28);
      overflow: hidden;
      transform: translateY(22px) scale(0.96);
      opacity: 0;
      transition: transform 460ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-vp.is-open .id-vp__sheet { transform: translateY(0) scale(1); opacity: 1; }
    .id-vp__sheet:focus { outline: none; }
    .id-vp__close {
      position: absolute;
      top: 16px;
      right: 16px;
      z-index: 3;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: 9999px;
      background: #FFFFFF;
      color: #0F172A;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 4px 10px rgba(15, 23, 42, 0.06);
      cursor: pointer;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-vp__close:hover { background: #F3F4F6; }
    .id-vp__close:active { transform: scale(0.98); }
    .id-vp__close:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }
    .id-vp__close svg { width: 19px; height: 19px; }

    .id-vp__viewport {
      flex: 1;
      min-height: 0;
      overflow: hidden;
      touch-action: pan-y;
      cursor: grab;
    }
    .id-vp__viewport:active { cursor: grabbing; }
    .id-vp__track {
      display: flex;
      height: 100%;
      will-change: transform;
      transition: transform 460ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-vp__track.is-dragging { transition: none; }
    .id-vp__slide {
      flex: 0 0 100%;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 22px;
      padding: 64px 28px 8px;
      user-select: none;
    }

    .id-vp__visual {
      position: relative;
      width: 100%;
      max-width: 300px;
      height: 196px;
      flex: 0 0 auto;
    }
    .id-vp__pill {
      position: absolute;
      left: 50%;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 13px 20px;
      border-radius: 9999px;
      background: #FFFFFF;
      color: #0F172A;
      white-space: nowrap;
      font-weight: 800;
      letter-spacing: -0.015em;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 10px 24px rgba(15, 23, 42, 0.08);
      transform: translateX(-50%);
      opacity: 0;
    }
    .id-vp__pill--front {
      top: 68px;
      z-index: 3;
      padding: 15px 24px;
      font-size: 25px;
    }
    .id-vp__pill--mid {
      top: 30px;
      z-index: 2;
      padding: 11px 18px;
      font-size: 19px;
      color: #475569;
      background: #FBFAF9;
      transform: translateX(-50%) scale(0.9);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 18px rgba(15, 23, 42, 0.05);
    }
    .id-vp__pill--back {
      top: 2px;
      z-index: 1;
      padding: 9px 16px;
      font-size: 15px;
      color: #64748b;
      background: #F7F6F5;
      transform: translateX(-50%) scale(0.8);
      box-shadow: none;
    }
    .id-vp__slide.is-active .id-vp__pill--front {
      animation: idVpPillInFront 560ms cubic-bezier(0.22, 1, 0.36, 1) 60ms both;
      opacity: 1;
    }
    .id-vp__slide.is-active .id-vp__pill--mid {
      animation: idVpPillInMid 560ms cubic-bezier(0.22, 1, 0.36, 1) 140ms both;
      opacity: 0.55;
    }
    .id-vp__slide.is-active .id-vp__pill--back {
      animation: idVpPillInBack 560ms cubic-bezier(0.22, 1, 0.36, 1) 220ms both;
      opacity: 0.32;
    }
    @keyframes idVpPillInFront {
      0% { opacity: 0; transform: translateX(-50%) translateY(16px) scale(0.86); }
      100% { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
    }
    @keyframes idVpPillInMid {
      0% { opacity: 0; transform: translateX(-50%) translateY(12px) scale(0.78); }
      100% { opacity: 0.55; transform: translateX(-50%) translateY(0) scale(0.9); }
    }
    @keyframes idVpPillInBack {
      0% { opacity: 0; transform: translateX(-50%) translateY(8px) scale(0.68); }
      100% { opacity: 0.32; transform: translateX(-50%) translateY(0) scale(0.8); }
    }

    .id-vp__bars {
      display: inline-flex;
      align-items: flex-end;
      gap: 3px;
      height: 20px;
      flex: 0 0 auto;
    }
    .id-vp__pill--mid .id-vp__bars { height: 15px; gap: 2px; }
    .id-vp__pill--back .id-vp__bars { height: 12px; gap: 2px; }
    .id-vp__bars i {
      display: block;
      width: 6px;
      border-radius: 3px;
      background: #2f9e5f;
      transform-origin: 50% 100%;
    }
    .id-vp__pill--mid .id-vp__bars i { width: 5px; background: #86c9a2; }
    .id-vp__pill--back .id-vp__bars i { width: 4px; background: #b9dcc8; }
    .id-vp__bars i:nth-child(1) { height: 9px; }
    .id-vp__bars i:nth-child(2) { height: 14px; }
    .id-vp__bars i:nth-child(3) { height: 20px; }
    .id-vp__slide.is-active .id-vp__pill--front .id-vp__bars i {
      animation: idVpBarPulse 1.6s ease-in-out infinite alternate;
    }
    .id-vp__slide.is-active .id-vp__pill--front .id-vp__bars i:nth-child(2) { animation-delay: 0.18s; }
    .id-vp__slide.is-active .id-vp__pill--front .id-vp__bars i:nth-child(3) { animation-delay: 0.36s; }
    @keyframes idVpBarPulse {
      0% { transform: scaleY(0.7); }
      100% { transform: scaleY(1); }
    }

    .id-vp__heading {
      margin: 0;
      text-align: center;
      font-size: 22px;
      line-height: 1.25;
      letter-spacing: -0.02em;
      font-weight: 800;
      color: #0F172A;
      opacity: 0;
      transform: translateY(10px);
    }
    .id-vp__copy {
      margin: -12px 0 0;
      max-width: 320px;
      text-align: center;
      font-size: 14px;
      line-height: 1.55;
      color: #475569;
      opacity: 0;
      transform: translateY(10px);
    }
    .id-vp__slide.is-active .id-vp__heading {
      animation: idVpRise 480ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both;
    }
    .id-vp__slide.is-active .id-vp__copy {
      animation: idVpRise 480ms cubic-bezier(0.22, 1, 0.36, 1) 260ms both;
    }
    @keyframes idVpRise {
      0% { opacity: 0; transform: translateY(10px); }
      100% { opacity: 1; transform: translateY(0); }
    }

    .id-vp__foot {
      flex: 0 0 auto;
      padding: 8px 26px max(24px, calc(env(safe-area-inset-bottom) + 12px));
      display: grid;
      gap: 16px;
    }
    .id-vp__dots {
      display: flex;
      justify-content: center;
      gap: 8px;
    }
    .id-vp__dot {
      width: 18px;
      height: 34px;
      padding: 0;
      border: 0;
      background: transparent;
      display: grid;
      place-items: center;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .id-vp__dot::before {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.2);
      transition: background-color 240ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-vp__dot[aria-current="true"]::before { width: 20px; background: #0F172A; }
    .id-vp__dot:focus-visible { outline: 2px solid #1b4332; outline-offset: 0; border-radius: 8px; }
    .id-vp__next {
      width: 100%;
      min-height: 52px;
      border: 0;
      border-radius: 9999px;
      background: #1b4332;
      color: #FFFFFF;
      font: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-vp__next:hover { background: #143528; }
    .id-vp__next:active { transform: scale(0.98); }
    .id-vp__next:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }

    @media (max-height: 660px) {
      .id-vp__slide { gap: 14px; padding-top: 54px; }
      .id-vp__visual { height: 164px; max-width: 280px; }
      .id-vp__pill--front { top: 56px; font-size: 22px; padding: 12px 20px; }
      .id-vp__pill--mid { top: 26px; font-size: 16px; padding: 9px 15px; }
      .id-vp__pill--back { top: 2px; font-size: 13px; padding: 7px 13px; }
      .id-vp__heading { font-size: 20px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .id-vp-entry__btn,
      .id-vp,
      .id-vp__sheet,
      .id-vp__track,
      .id-vp__close,
      .id-vp__dot::before,
      .id-vp__next,
      .id-vp__pill,
      .id-vp__heading,
      .id-vp__copy,
      .id-vp__bars i { transition: none !important; animation: none !important; }
      .id-vp__slide.is-active .id-vp__pill--front { opacity: 1 !important; transform: translateX(-50%) !important; }
      .id-vp__slide.is-active .id-vp__pill--mid { opacity: 0.55 !important; transform: translateX(-50%) scale(0.9) !important; }
      .id-vp__slide.is-active .id-vp__pill--back { opacity: 0.32 !important; transform: translateX(-50%) scale(0.8) !important; }
      .id-vp__slide.is-active .id-vp__heading { opacity: 1 !important; transform: none !important; }
      .id-vp__slide.is-active .id-vp__copy { opacity: 1 !important; transform: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function entryIcon() {
  return `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <rect x="6" y="8" width="30" height="12" rx="6" fill="#C7DACD"/>
    <rect x="12" y="20" width="32" height="13" rx="6.5" fill="#E4EEE7"/>
    <rect x="5" y="31" width="38" height="14" rx="7" fill="#1b4332"/>
    <rect x="12" y="36" width="4" height="4" rx="1" fill="#7BD39C"/>
    <rect x="17.5" y="34.5" width="4" height="5.5" rx="1" fill="#7BD39C"/>
    <rect x="23" y="33" width="4" height="7" rx="1" fill="#7BD39C"/>
    <rect x="31" y="36" width="7" height="4" rx="2" fill="#FFFFFF"/>
  </svg>`;
}

function slideMarkup(slide, index) {
  return `<section class="id-vp__slide" data-vp-slide="${index}" aria-label="Page ${index + 1} of ${SLIDES.length}">
    <div class="id-vp__visual" aria-hidden="true">
      <div class="id-vp__pill id-vp__pill--back">
        <span class="id-vp__bars"><i></i><i></i><i></i></span>
        <span>${slide.behindBack}</span>
      </div>
      <div class="id-vp__pill id-vp__pill--mid">
        <span class="id-vp__bars"><i></i><i></i><i></i></span>
        <span>${slide.behindTop}</span>
      </div>
      <div class="id-vp__pill id-vp__pill--front">
        <span class="id-vp__bars"><i></i><i></i><i></i></span>
        <span><span data-vp-count>0</span> ${slide.unit}</span>
      </div>
    </div>
    <h2 class="id-vp__heading">${slide.heading}</h2>
    <p class="id-vp__copy">${slide.copy}</p>
  </section>`;
}

function buildEntry() {
  const entry = document.createElement('section');
  entry.className = 'id-vp-entry';
  entry.id = 'idValuePropsEntry';
  entry.setAttribute('aria-label', 'Why Idilewa');
  entry.innerHTML = `
    <span class="id-vp-entry__icon" aria-hidden="true">${entryIcon()}</span>
    <div class="id-vp-entry__copy">
      <strong>Why Ìdíléwa?</strong>
      <span>Take a quick look at what makes learning here different.</span>
    </div>
    <button type="button" class="id-vp-entry__btn" id="idValuePropsOpen">See why</button>
  `;
  return entry;
}

function buildOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'id-vp';
  overlay.id = 'idValueProps';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `
    <div class="id-vp__backdrop" data-vp-close></div>
    <section class="id-vp__sheet" role="dialog" aria-modal="true" aria-labelledby="idVpHeading" tabindex="-1">
      <button class="id-vp__close" type="button" aria-label="Close" data-vp-close>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
      <div class="id-vp__viewport" id="idVpViewport">
        <div class="id-vp__track" id="idVpTrack">
          ${SLIDES.map(slideMarkup).join('')}
        </div>
      </div>
      <div class="id-vp__foot">
        <div class="id-vp__dots" role="group" aria-label="Pages">
          ${SLIDES.map((_, i) => `<button type="button" class="id-vp__dot" aria-label="Page ${i + 1}" data-vp-dot="${i}" ${i === 0 ? 'aria-current="true"' : ''}></button>`).join('')}
        </div>
        <button type="button" class="id-vp__next" id="idVpNext">Next</button>
      </div>
    </section>
  `;
  // Associate the dialog label with the first slide heading.
  const firstHeading = overlay.querySelector('.id-vp__heading');
  if (firstHeading) firstHeading.id = 'idVpHeading';
  return overlay;
}

let entryEl = null;
let overlay = null;
let viewport = null;
let track = null;
let nextBtn = null;
let current = 0;
let lastFocus = null;
let countFrame = 0;
let suppressClick = false;

function slideWidth() {
  return viewport ? viewport.clientWidth : 0;
}

function setTrackOffset(px, animate) {
  track.classList.toggle('is-dragging', !animate);
  track.style.transform = `translate3d(${px}px, 0, 0)`;
}

function placeTrack(index, animate) {
  setTrackOffset(-index * slideWidth(), animate !== false);
}

function animateCount(slideEl) {
  const el = slideEl.querySelector('[data-vp-count]');
  if (!el) return;
  const target = SLIDES[Number(slideEl.dataset.vpSlide)].metric;
  if (countFrame) window.cancelAnimationFrame(countFrame);
  if (reducedMotion) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 760);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(target * eased));
    if (t < 1) countFrame = window.requestAnimationFrame(step);
  };
  countFrame = window.requestAnimationFrame(step);
}

function setActive(index) {
  const slides = [...overlay.querySelectorAll('.id-vp__slide')];
  slides.forEach((slide, i) => slide.classList.toggle('is-active', i === index));
  overlay.querySelectorAll('[data-vp-dot]').forEach((dot, i) => {
    if (i === index) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
  nextBtn.textContent = index === SLIDES.length - 1 ? 'Done' : 'Next';
  // Restart the CSS entrance animations for the active slide.
  const active = slides[index];
  active.querySelectorAll('.id-vp__pill, .id-vp__heading, .id-vp__copy').forEach((node) => {
    node.style.animation = 'none';
    // Force style flush so the animation restarts.
    void node.offsetWidth;
    node.style.animation = '';
  });
  animateCount(active);
}

function goTo(index, animate) {
  const next = Math.max(0, Math.min(SLIDES.length - 1, index));
  const changed = next !== current;
  current = next;
  placeTrack(current, animate !== false);
  if (changed || !slideWidth()) setActive(current);
  else {
    nextBtn.textContent = current === SLIDES.length - 1 ? 'Done' : 'Next';
  }
}

function openOverlay() {
  lastFocus = document.activeElement;
  current = 0;
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  placeTrack(0, false);
  setActive(0);
  window.setTimeout(() => {
    overlay.querySelector('.id-vp__sheet')?.focus({ preventScroll: true });
  }, reducedMotion ? 0 : 140);
}

function closeOverlay() {
  if (!overlay.classList.contains('is-open')) return;
  if (countFrame) { window.cancelAnimationFrame(countFrame); countFrame = 0; }
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (lastFocus && lastFocus !== document.body && lastFocus.isConnected && typeof lastFocus.focus === 'function') {
    lastFocus.focus({ preventScroll: true });
  } else {
    entryEl?.querySelector('#idValuePropsOpen')?.focus({ preventScroll: true });
  }
}

function wireSwipe() {
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dragging = false;
  let startedOnControl = false;

  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest('button, a')) { startedOnControl = true; return; }
    startedOnControl = false;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startTime = performance.now();
    dragging = false;
    try { viewport.setPointerCapture(pointerId); } catch (_) { /* synthetic events */ }
  });

  viewport.addEventListener('pointermove', (event) => {
    if (startedOnControl || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!dragging) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) dragging = true;
      else if (Math.abs(dy) > 10) { pointerId = null; startedOnControl = true; return; }
      else return;
    }
    let offset = dx;
    const atStart = current === 0 && dx > 0;
    const atEnd = current === SLIDES.length - 1 && dx < 0;
    if (atStart || atEnd) offset = dx * 0.28;
    setTrackOffset(-current * slideWidth() + offset, false);
  });

  const finish = (event) => {
    if (startedOnControl || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dt = Math.max(1, performance.now() - startTime);
    const velocity = dx / dt;
    const width = slideWidth() || 1;
    pointerId = null;
    if (!dragging) return;
    dragging = false;
    let target = current;
    if (dx < 0 && (Math.abs(dx) > width * 0.2 || velocity < -0.35)) target = current + 1;
    else if (dx > 0 && (Math.abs(dx) > width * 0.2 || velocity > 0.35)) target = current - 1;
    target = Math.max(0, Math.min(SLIDES.length - 1, target));
    suppressClick = true;
    window.setTimeout(() => { suppressClick = false; }, 60);
    goTo(target, true);
  };
  viewport.addEventListener('pointerup', finish);
  viewport.addEventListener('pointercancel', finish);
  // Block accidental link clicks right after a drag.
  viewport.addEventListener('click', (event) => {
    if (suppressClick) event.preventDefault();
  }, true);
}

function boot() {
  if (window.__idilewaValuePropsBooted) return;
  window.__idilewaValuePropsBooted = true;
  injectStyles();

  overlay = buildOverlay();
  document.body.appendChild(overlay);
  viewport = overlay.querySelector('#idVpViewport');
  track = overlay.querySelector('#idVpTrack');
  nextBtn = overlay.querySelector('#idVpNext');

  wireSwipe();

  overlay.querySelectorAll('[data-vp-close]').forEach((el) => el.addEventListener('click', closeOverlay));
  nextBtn.addEventListener('click', () => {
    if (current >= SLIDES.length - 1) closeOverlay();
    else goTo(current + 1, true);
  });
  overlay.querySelectorAll('[data-vp-dot]').forEach((dot) => {
    dot.addEventListener('click', () => goTo(Number(dot.dataset.vpDot), true));
  });

  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeOverlay();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(current + 1, true);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(current - 1, true);
      return;
    }
    if (event.key === 'Tab') {
      const focusable = [...overlay.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const idx = focusable.indexOf(document.activeElement);
      if (event.shiftKey && idx <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && idx === focusable.length - 1) {
        event.preventDefault();
        focusable[0].focus();
      }
    }
  });

  window.addEventListener('resize', () => {
    if (overlay.classList.contains('is-open')) placeTrack(current, false);
  });

  function mountEntry() {
    if (entryEl && entryEl.isConnected) return;
    const home = document.getElementById('home');
    if (!home) return;
    const hero = home.querySelector('.hero.id-hero');
    if (!hero) return;
    entryEl = buildEntry();
    hero.insertAdjacentElement('afterend', entryEl);
    entryEl.querySelector('#idValuePropsOpen').addEventListener('click', openOverlay);
  }

  const root = document.getElementById('main') || document.body;
  const observer = new MutationObserver(() => window.requestAnimationFrame(mountEntry));
  observer.observe(root, { childList: true, subtree: true });
  mountEntry();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
