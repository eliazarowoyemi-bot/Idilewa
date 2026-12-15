const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const TIERS = [
  {
    id: 'bronze',
    name: 'Bronze League',
    tagline: 'The first step',
    copy: 'You showed up and started learning. Every journey begins here.',
    color: '#d9a066',
    colorDeep: '#9a5b2a',
    bg: 'radial-gradient(circle at 50% 34%, #6b4a2e 0%, #2f2116 52%, #17110b 100%)',
    highest: false,
  },
  {
    id: 'silver',
    name: 'Silver League',
    tagline: 'Steady hands',
    copy: 'You kept going week after week. Your circle noticed.',
    color: '#cbd5e1',
    colorDeep: '#7b8798',
    bg: 'radial-gradient(circle at 50% 34%, #46586e 0%, #1e293b 52%, #0d131c 100%)',
    highest: false,
  },
  {
    id: 'gold',
    name: 'Gold League',
    tagline: 'Bright and bold',
    copy: 'Your language and culture grew bright this year. Keep shining.',
    color: '#f0ad28',
    colorDeep: '#b0770a',
    bg: 'radial-gradient(circle at 50% 34%, #8a5f0e 0%, #4a3306 52%, #1d1403 100%)',
    highest: false,
  },
  {
    id: 'pearl',
    name: 'Pearl League',
    tagline: 'Your highest league',
    copy: 'You reached the top of your journey this year. A true keeper of words.',
    color: '#f9a8d4',
    colorDeep: '#be4f92',
    bg: 'radial-gradient(circle at 50% 34%, #7c2f6c 0%, #43163c 52%, #1c0a19 100%)',
    highest: true,
  },
];

function injectStyles() {
  if (document.getElementById('id-trophy-style')) return;
  const style = document.createElement('style');
  style.id = 'id-trophy-style';
  style.textContent = `
    .id-trophy-launch {
      width: 100%;
      margin: 0 0 18px;
      padding: 18px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      border: 0;
      border-radius: 20px;
      background: linear-gradient(130deg, #7a5410, #3b2a05 70%);
      color: #FFFFFF;
      text-align: left;
      cursor: pointer;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.18);
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-trophy-launch:hover { box-shadow: 0 14px 32px rgba(15, 23, 42, 0.24); }
    .id-trophy-launch:active { transform: scale(0.985); }
    .id-trophy-launch:focus-visible { outline: 3px solid #f0ad28; outline-offset: 3px; }
    .id-trophy-launch span { display: grid; gap: 3px; }
    .id-trophy-launch strong { font-size: 18px; letter-spacing: -0.02em; }
    .id-trophy-launch small { color: #f6e3b8; font-size: 13px; }
    .id-trophy-launch svg { width: 46px; height: 56px; flex: 0 0 auto; }

    .id-trophy {
      position: fixed;
      inset: 0;
      z-index: 99981;
      display: none;
      overflow: hidden;
      background: #17110b;
      color: #FFFFFF;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
    }
    .id-trophy.is-open { display: block; }
    .id-trophy__bg { position: absolute; inset: 0; pointer-events: none; }
    .id-trophy__bg-layer {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 720ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-trophy__bg-layer.is-active { opacity: 1; }
    .id-trophy__sparkles { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .id-trophy__sparkle {
      position: absolute;
      color: #ffe28a;
      opacity: 0;
      animation: idTrophyBurst 1.5s ease-out forwards;
    }
    @keyframes idTrophyBurst {
      0% { opacity: 0; transform: translateY(16px) scale(0.3) rotate(0deg); }
      28% { opacity: 1; transform: translateY(0) scale(1.15) rotate(40deg); }
      100% { opacity: 0; transform: translateY(-22px) scale(0.7) rotate(110deg); }
    }
    .id-trophy__chrome {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      z-index: 4;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: max(16px, env(safe-area-inset-top)) 18px 10px;
    }
    .id-trophy__heading { font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(255,255,255,0.8); }
    .id-trophy__close {
      width: 40px;
      height: 40px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.16);
      color: #FFFFFF;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
    }
    .id-trophy__close:hover { background: rgba(255, 255, 255, 0.26); }
    .id-trophy__close:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }

    .id-trophy__viewport {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: grid;
      grid-template-rows: auto 1fr auto;
      padding-top: max(64px, env(safe-area-inset-top));
      padding-bottom: max(22px, env(safe-area-inset-bottom));
    }
    .id-trophy__intro { padding: 0 20px; text-align: center; }
    .id-trophy__intro h2 { margin: 0 0 4px; font-size: clamp(20px, 5.4vw, 26px); letter-spacing: -0.03em; }
    .id-trophy__intro p { margin: 0; color: rgba(255, 255, 255, 0.72); font-size: 13px; }

    .id-trophy__track {
      display: flex;
      align-items: center;
      overflow-x: auto;
      overflow-y: hidden;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      cursor: grab;
      touch-action: pan-x;
    }
    .id-trophy__track::-webkit-scrollbar { display: none; }
    .id-trophy__track.is-dragging { cursor: grabbing; scroll-snap-type: none; }
    .id-trophy__slide {
      flex: 0 0 100%;
      min-width: 100%;
      scroll-snap-align: center;
      scroll-snap-stop: always;
      display: grid;
      place-items: center;
      padding: 8px 20px 0;
    }
    .id-trophy__holder {
      position: relative;
      width: min(260px, 64vw);
      aspect-ratio: 4 / 5;
      display: grid;
      place-items: end center;
      will-change: transform, opacity;
    }
    .id-trophy__halo {
      position: absolute;
      left: 50%;
      top: 46%;
      width: 118%;
      aspect-ratio: 1;
      transform: translate(-50%, -50%);
      border-radius: 50%;
      background: radial-gradient(circle, var(--tier-glow, rgba(240,173,40,0.5)) 0%, transparent 64%);
      filter: blur(16px);
      opacity: 0.75;
      pointer-events: none;
    }
    .id-trophy__ring {
      position: absolute;
      left: 50%;
      bottom: 12%;
      width: 78%;
      aspect-ratio: 1 / 0.34;
      transform: translateX(-50%);
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.2);
      background: radial-gradient(ellipse at center, rgba(255,255,255,0.16) 0%, transparent 68%);
    }
    .id-trophy__trophy { position: relative; width: 86%; height: auto; filter: drop-shadow(0 16px 22px rgba(0,0,0,0.35)); }
    .id-trophy__highest {
      position: absolute;
      top: 2%;
      left: 50%;
      transform: translateX(-50%);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 12px;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.92);
      color: #5b2a50;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.02em;
      white-space: nowrap;
    }

    .id-trophy__footer { padding: 0 22px; text-align: center; }
    .id-trophy__caption { min-height: 84px; }
    .id-trophy__caption h3 { margin: 0 0 4px; font-size: 24px; letter-spacing: -0.02em; }
    .id-trophy__caption p { margin: 0 auto; max-width: 340px; color: rgba(255, 255, 255, 0.78); font-size: 14px; line-height: 1.5; }
    .id-trophy__controls { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 10px; }
    .id-trophy__arrow {
      width: 42px;
      height: 42px;
      border: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.16);
      color: #FFFFFF;
      font-size: 18px;
      cursor: pointer;
    }
    .id-trophy__arrow:hover:not(:disabled) { background: rgba(255, 255, 255, 0.28); }
    .id-trophy__arrow:disabled { opacity: 0.35; cursor: default; }
    .id-trophy__arrow:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
    .id-trophy__dots { display: flex; align-items: center; gap: 7px; }
    .id-trophy__dot {
      width: 8px;
      height: 8px;
      padding: 0;
      border: 0;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.34);
      cursor: pointer;
      transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1), background 260ms ease;
    }
    .id-trophy__dot.is-active { width: 24px; background: #FFFFFF; }
    .id-trophy__dot:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
    .id-trophy__hint { margin: 10px 0 0; color: rgba(255, 255, 255, 0.55); font-size: 12px; }

    @media (prefers-reduced-motion: reduce) {
      .id-trophy__bg-layer,
      .id-trophy__dot { transition: none; }
      .id-trophy__sparkle { animation: none; opacity: 0.9; }
      .id-trophy-launch { transition: none; }
    }
  `;
  document.head.appendChild(style);
}

function trophySvg(tier, index) {
  const gid = `idTrophyGrad${index}`;
  return `<svg class="id-trophy__trophy" viewBox="0 0 220 260" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff7dd"/>
        <stop offset="0.35" stop-color="${tier.color}"/>
        <stop offset="0.75" stop-color="${tier.color}"/>
        <stop offset="1" stop-color="${tier.colorDeep}"/>
      </linearGradient>
    </defs>
    <path d="M140 26c34 0 52 10 52 30 0 32-26 60-60 72" fill="none" stroke="${tier.colorDeep}" stroke-width="16" stroke-linecap="round"/>
    <path d="M80 26c-34 0-52 10-52 30 0 32 26 60 60 72" fill="none" stroke="${tier.colorDeep}" stroke-width="16" stroke-linecap="round"/>
    <path d="M58 22h104v52c0 42-22 76-52 92-30-16-52-50-52-92V22Z" fill="url(#${gid})" stroke="${tier.colorDeep}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M78 40c0 34 8 62 22 80" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="8" stroke-linecap="round"/>
    <rect x="98" y="164" width="24" height="34" rx="6" fill="${tier.colorDeep}"/>
    <path d="M68 198h84l12 40H56Z" fill="url(#${gid})" stroke="${tier.colorDeep}" stroke-width="5" stroke-linejoin="round"/>
    <rect x="44" y="232" width="132" height="18" rx="8" fill="${tier.colorDeep}"/>
    <path d="M110 74l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2Z" fill="#fff7dd" opacity="0.92"/>
  </svg>`;
}

function build() {
  injectStyles();

  const overlay = document.createElement('div');
  overlay.className = 'id-trophy';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'idTrophyHeading');
  overlay.innerHTML = `
    <div class="id-trophy__bg" aria-hidden="true">
      ${TIERS.map((tier, i) => `<div class="id-trophy__bg-layer" data-tier-bg="${i}" style="background:${tier.bg}"></div>`).join('')}
      <div class="id-trophy__sparkles"></div>
    </div>
    <div class="id-trophy__chrome">
      <span class="id-trophy__heading" id="idTrophyHeading">Your league journey</span>
      <button class="id-trophy__close" type="button" id="idTrophyClose" aria-label="Close league trophies">✕</button>
    </div>
    <div class="id-trophy__viewport">
      <div class="id-trophy__intro">
        <h2>Swipe through your leagues</h2>
        <p>Each trophy marks a step you climbed this year.</p>
      </div>
      <div class="id-trophy__track" id="idTrophyTrack" tabindex="0" aria-label="League trophies carousel">
        ${TIERS.map((tier, i) => `
          <div class="id-trophy__slide" data-index="${i}">
            <div class="id-trophy__holder" style="--tier-glow:${tier.color}66">
              ${tier.highest ? '<span class="id-trophy__highest">✦ Highest league</span>' : ''}
              <span class="id-trophy__halo"></span>
              <span class="id-trophy__ring"></span>
              ${trophySvg(tier, i)}
            </div>
          </div>`).join('')}
      </div>
      <div class="id-trophy__footer">
        <div class="id-trophy__caption" aria-live="polite">
          <h3 id="idTrophyName">${TIERS[0].name}</h3>
          <p id="idTrophyCopy">${TIERS[0].copy}</p>
        </div>
        <div class="id-trophy__controls">
          <button class="id-trophy__arrow" type="button" id="idTrophyPrev" aria-label="Previous trophy">←</button>
          <div class="id-trophy__dots" role="tablist" aria-label="League trophies">
            ${TIERS.map((tier, i) => `<button class="id-trophy__dot${i === 0 ? ' is-active' : ''}" type="button" role="tab" aria-label="${tier.name}" aria-selected="${i === 0}" data-dot="${i}"></button>`).join('')}
          </div>
          <button class="id-trophy__arrow" type="button" id="idTrophyNext" aria-label="Next trophy">→</button>
        </div>
        <p class="id-trophy__hint">Swipe left or right</p>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const track = overlay.querySelector('#idTrophyTrack');
  const holders = Array.from(overlay.querySelectorAll('.id-trophy__holder'));
  const bgLayers = Array.from(overlay.querySelectorAll('[data-tier-bg]'));
  const sparkleLayer = overlay.querySelector('.id-trophy__sparkles');
  const nameEl = overlay.querySelector('#idTrophyName');
  const copyEl = overlay.querySelector('#idTrophyCopy');
  const dots = Array.from(overlay.querySelectorAll('[data-dot]'));
  const prevButton = overlay.querySelector('#idTrophyPrev');
  const nextButton = overlay.querySelector('#idTrophyNext');
  const closeButton = overlay.querySelector('#idTrophyClose');
  let activeIndex = 0;
  let lastFocus = null;
  let rafId = 0;
  let snapTimer = 0;

  function burstSparkles(tier) {
    sparkleLayer.innerHTML = '';
    const count = tier.highest ? 22 : 12;
    const tint = tier.highest ? '#ffd7ef' : '#ffe28a';
    for (let i = 0; i < count; i += 1) {
      const sparkle = document.createElement('span');
      sparkle.className = 'id-trophy__sparkle';
      sparkle.textContent = i % 3 === 0 ? '✦' : (i % 3 === 1 ? '✧' : '•');
      const angle = Math.random() * Math.PI * 2;
      const radius = 16 + Math.random() * 34;
      sparkle.style.left = `${50 + Math.cos(angle) * radius}%`;
      sparkle.style.top = `${42 + Math.sin(angle) * radius * 0.9}%`;
      sparkle.style.color = tint;
      sparkle.style.fontSize = `${10 + Math.random() * 16}px`;
      sparkle.style.animationDelay = `${(Math.random() * 0.5).toFixed(2)}s`;
      sparkleLayer.appendChild(sparkle);
    }
  }

  function setActive(index, withBurst = true) {
    activeIndex = Math.max(0, Math.min(TIERS.length - 1, index));
    const tier = TIERS[activeIndex];
    bgLayers.forEach((layer, i) => layer.classList.toggle('is-active', i === activeIndex));
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', i === activeIndex);
      dot.setAttribute('aria-selected', String(i === activeIndex));
    });
    nameEl.textContent = tier.name;
    copyEl.textContent = tier.copy;
    prevButton.disabled = activeIndex === 0;
    nextButton.disabled = activeIndex === TIERS.length - 1;
    if (withBurst && !reducedMotion) burstSparkles(tier);
  }

  function updateTransforms() {
    rafId = 0;
    if (reducedMotion) {
      holders.forEach((holder) => { holder.style.transform = ''; holder.style.opacity = ''; });
      return;
    }
    const trackRect = track.getBoundingClientRect();
    const centerX = trackRect.left + trackRect.width / 2;
    const width = trackRect.width || 1;
    holders.forEach((holder) => {
      const rect = holder.getBoundingClientRect();
      const offset = (rect.left + rect.width / 2 - centerX) / width;
      const clamped = Math.max(-1.15, Math.min(1.15, offset));
      const abs = Math.min(1, Math.abs(clamped));
      const scale = 1 - abs * 0.4;
      const rotateY = -clamped * 26;
      const translateY = abs * 16;
      holder.style.transform = `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(3)}) rotateY(${rotateY.toFixed(2)}deg)`;
      holder.style.opacity = String(Math.max(0.28, 1 - abs * 0.5).toFixed(3));
      holder.style.zIndex = String(10 - Math.round(abs * 8));
    });
  }

  function scheduleTransforms() {
    if (!rafId) rafId = window.requestAnimationFrame(updateTransforms);
  }

  function goTo(index, instant = false) {
    const clamped = Math.max(0, Math.min(TIERS.length - 1, index));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: instant || reducedMotion ? 'auto' : 'smooth' });
  }

  function settle() {
    const width = track.clientWidth || 1;
    const index = Math.round(track.scrollLeft / width);
    if (index !== activeIndex) setActive(index);
    updateTransforms();
  }

  track.addEventListener('scroll', () => {
    scheduleTransforms();
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(settle, 140);
  }, { passive: true });

  // Mouse drag support for desktop (touch uses native scroll).
  let dragging = false;
  let dragStartX = 0;
  let dragStartScroll = 0;
  let dragMoved = false;
  track.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') return;
    dragging = true;
    dragMoved = false;
    dragStartX = event.clientX;
    dragStartScroll = track.scrollLeft;
    track.classList.add('is-dragging');
    track.setPointerCapture?.(event.pointerId);
  });
  track.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragStartX;
    if (Math.abs(dx) > 4) dragMoved = true;
    track.scrollLeft = dragStartScroll - dx;
  });
  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    track.releasePointerCapture?.(event.pointerId);
    if (dragMoved) {
      const width = track.clientWidth || 1;
      const index = Math.round((track.scrollLeft + (dragStartScroll <= track.scrollLeft ? 0 : 0)) / width);
      goTo(index);
    }
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  prevButton.addEventListener('click', () => goTo(activeIndex - 1));
  nextButton.addEventListener('click', () => goTo(activeIndex + 1));
  dots.forEach((dot) => {
    dot.addEventListener('click', () => goTo(Number(dot.dataset.dot)));
  });
  track.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); goTo(activeIndex + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(activeIndex - 1); }
  });
  closeButton.addEventListener('click', () => close());
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') close();
  });
  window.addEventListener('resize', scheduleTransforms);

  function open(trigger) {
    lastFocus = trigger || document.activeElement;
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    track.scrollLeft = 0;
    setActive(0, false);
    window.requestAnimationFrame(() => {
      updateTransforms();
      setActive(0, true);
      closeButton.focus();
    });
  }

  function close() {
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
    lastFocus?.focus?.();
  }

  return { open };
}

function setup() {
  if (document.getElementById('id-trophy-style')) return;
  const overlay = build();

  function ensureLaunch() {
    const profile = document.querySelector('.profile-page');
    if (!profile || document.getElementById('idTrophyLaunch')) return;
    const welcome = profile.querySelector('.profile-welcome');
    if (!welcome) return;
    const button = document.createElement('button');
    button.id = 'idTrophyLaunch';
    button.type = 'button';
    button.className = 'id-trophy-launch';
    button.innerHTML = `
      <span>
        <strong>Your league trophies</strong>
        <small>Swipe through your year in leagues</small>
      </span>
      <svg viewBox="0 0 46 56" aria-hidden="true" focusable="false">
        <path d="M10 8h26v12c0 9-5 16-13 20-8-4-13-11-13-20V8Z" fill="#f0ad28"/>
        <path d="M10 12H4c0 7 3 12 9 14M36 12h6c0 7-3 12-9 14" fill="none" stroke="#b0770a" stroke-width="3" stroke-linecap="round"/>
        <rect x="20" y="39" width="6" height="8" fill="#b0770a"/>
        <rect x="11" y="47" width="24" height="7" rx="3" fill="#f0ad28"/>
      </svg>
    `;
    button.addEventListener('click', () => overlay.open(button));
    const anchor = document.getElementById('idFinaleLaunch') || welcome;
    anchor.insertAdjacentElement('afterend', button);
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
