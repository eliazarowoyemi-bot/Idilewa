const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STORAGE_KEY = 'idilewa-daily-scratch-reward';
const CONFETTI_COLORS = ['#e5484d', '#9b51e0', '#30a46c', '#3b82f6', '#f5c518', '#ff8a1f', '#b08968'];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function completedStageCount() {
  try {
    const all = JSON.parse(localStorage.getItem('idilewa-progress') || '{}');
    return Object.values(all).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
  } catch (_) {
    return 0;
  }
}

function rewardCoinsForToday() {
  const key = todayKey();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  const bonus = Math.min(20, completedStageCount() * 2);
  return 30 + (hash % 40) + bonus;
}

function readClaim() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (data && data.date === todayKey() && Number.isFinite(data.coins)) return data;
  } catch (_) { /* ignore */ }
  return null;
}

function saveClaim(coins) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ date: todayKey(), coins }));
  } catch (_) { /* ignore */ }
}

function injectStyles() {
  if (document.getElementById('id-scratch-style')) return;
  const style = document.createElement('style');
  style.id = 'id-scratch-style';
  style.textContent = `
    .id-scratch-entry {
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
    .id-scratch-entry__coin {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      flex: 0 0 auto;
      border-radius: 16px;
      background: linear-gradient(160deg, #FBEBC2 0%, #F6D48C 100%);
    }
    .id-scratch-entry__coin svg { width: 32px; height: 32px; display: block; }
    .id-scratch-entry__copy { flex: 1; min-width: 0; }
    .id-scratch-entry__copy strong {
      display: block;
      font-size: 15px;
      letter-spacing: -0.01em;
      color: #0F172A;
    }
    .id-scratch-entry__copy span {
      display: block;
      margin-top: 2px;
      font-size: 12.5px;
      line-height: 1.4;
      color: #475569;
    }
    .id-scratch-entry__btn {
      flex: 0 0 auto;
      min-height: 44px;
      padding: 0 16px;
      border: 0;
      border-radius: 9999px;
      background: #1b4332;
      color: #FFFFFF;
      font: inherit;
      font-size: 13.5px;
      font-weight: 800;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-scratch-entry__btn:hover { background: #143528; }
    .id-scratch-entry__btn:active { transform: scale(0.98); }
    .id-scratch-entry__btn:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }
    @media (max-width: 460px) {
      .id-scratch-entry { flex-wrap: wrap; }
      .id-scratch-entry__copy { min-width: calc(100% - 64px); }
      .id-scratch-entry__btn { width: 100%; }
    }

    .id-scratch {
      position: fixed;
      inset: 0;
      z-index: 9700;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgba(15, 23, 42, 0.46);
      opacity: 0;
      visibility: hidden;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 260ms;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      -webkit-tap-highlight-color: transparent;
    }
    .id-scratch.is-open {
      opacity: 1;
      visibility: visible;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-scratch__backdrop { position: absolute; inset: 0; }
    .id-scratch__confetti {
      position: fixed;
      inset: 0;
      overflow: hidden;
      pointer-events: none;
      z-index: 2;
    }
    .id-scratch__piece {
      position: absolute;
      left: 50%;
      top: 42%;
      background: var(--c, #e5484d);
      opacity: 0;
      will-change: transform, opacity;
    }
    .id-scratch__piece--rect { width: var(--w, 9px); height: var(--h, 13px); border-radius: 2px; }
    .id-scratch__piece--streamer { width: var(--w, 26px); height: var(--h, 4px); border-radius: 999px; }
    .id-scratch__piece.is-flying {
      animation: idScratchFly var(--dur, 2s) cubic-bezier(0.16, 0.7, 0.4, 1) var(--delay, 0s) forwards;
    }
    @keyframes idScratchFly {
      0% { opacity: 0; transform: translate(-50%, -50%) scale(0.4) rotate(0deg); }
      10% { opacity: 1; }
      55% { opacity: 1; transform: translate(calc(-50% + var(--dx) * 0.8), calc(-50% + var(--dy) * 0.8)) scale(1) rotate(calc(var(--spin) * 0.5 * 1deg)); }
      100% { opacity: 0; transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy) + var(--fall))) scale(0.85) rotate(calc(var(--spin) * 1deg)); }
    }

    .id-scratch__card {
      position: relative;
      z-index: 1;
      width: min(360px, 100%);
      padding: 26px 22px 22px;
      border-radius: 30px;
      background: linear-gradient(180deg, #F6F4FF 0%, #FCFBFF 46%, #FFFFFF 100%);
      color: #0F172A;
      text-align: center;
      box-shadow: 0 26px 70px rgba(15, 23, 42, 0.3);
      transform: translateY(24px) scale(0.95);
      opacity: 0;
      transition: transform 460ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-scratch.is-open .id-scratch__card { transform: translateY(0) scale(1); opacity: 1; }
    .id-scratch__close {
      position: absolute;
      top: 12px;
      right: 12px;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: #475569;
      cursor: pointer;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-scratch__close:hover { background: rgba(15, 23, 42, 0.06); }
    .id-scratch__close:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-scratch__close svg { width: 20px; height: 20px; }

    .id-scratch__tile {
      position: relative;
      width: 244px;
      height: 244px;
      margin: 6px auto 18px;
      border-radius: 30px;
      overflow: hidden;
      background:
        repeating-linear-gradient(0deg, rgba(176, 137, 104, 0.13) 0 1px, transparent 1px 34px),
        repeating-linear-gradient(90deg, rgba(176, 137, 104, 0.13) 0 1px, transparent 1px 34px),
        linear-gradient(160deg, #FBE8BC 0%, #F7D793 55%, #F3C873 100%);
      box-shadow: inset 0 0 0 1px rgba(176, 119, 10, 0.16), 0 14px 26px rgba(224, 164, 40, 0.16);
    }
    .id-scratch__coin {
      position: absolute;
      filter: drop-shadow(0 10px 10px rgba(150, 96, 8, 0.28));
      opacity: 0;
      transform: scale(0.5) rotate(0deg);
    }
    .id-scratch__coin svg { width: 100%; height: 100%; display: block; }
    .id-scratch__coin--big { width: 98px; height: 98px; left: 64px; top: 42px; }
    .id-scratch__coin--small { width: 84px; height: 84px; left: 110px; top: 106px; }
    .id-scratch.is-revealed.is-fresh .id-scratch__coin {
      animation: idScratchCoinPop 640ms cubic-bezier(0.22, 1, 0.36, 1) var(--coin-delay, 0s) both, idScratchCoinFloat 2.8s ease-in-out calc(640ms + var(--coin-delay, 0s)) infinite alternate;
    }
    .id-scratch.is-revealed:not(.is-fresh) .id-scratch__coin {
      opacity: 1;
      transform: scale(1);
    }
    @keyframes idScratchCoinPop {
      0% { opacity: 0; transform: translateY(22px) scale(0.4) rotate(-24deg); }
      62% { opacity: 1; transform: translateY(-8px) scale(1.1) rotate(6deg); }
      100% { opacity: 1; transform: translateY(0) scale(1) rotate(0deg); }
    }
    @keyframes idScratchCoinFloat {
      0% { transform: translateY(0) rotate(-4deg); }
      100% { transform: translateY(-7px) rotate(4deg); }
    }
    .id-scratch__coin--big { --coin-delay: 0.05s; }
    .id-scratch__coin--small { --coin-delay: 0.16s; }

    .id-scratch__canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: grab;
      transition: opacity 380ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-scratch__canvas:active { cursor: grabbing; }
    .id-scratch.is-revealed .id-scratch__canvas { opacity: 0; pointer-events: none; }

    .id-scratch__text { position: relative; min-height: 74px; }
    .id-scratch__group {
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-scratch__group--before { position: absolute; inset: 0; }
    .id-scratch.is-revealed .id-scratch__group--before { opacity: 0; transform: translateY(-6px); pointer-events: none; }
    .id-scratch__hint-title {
      margin: 0 0 4px;
      font-size: 21px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0F172A;
    }
    .id-scratch__hint-sub { margin: 0; font-size: 13px; line-height: 1.45; color: #475569; }
    .id-scratch__reveal { transform: translateY(8px) scale(0.94); opacity: 0; }
    .id-scratch.is-revealed .id-scratch__reveal { transform: translateY(0) scale(1); opacity: 1; }
    .id-scratch.is-revealed.is-fresh .id-scratch__reveal {
      animation: idScratchTextPop 480ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both;
    }
    @keyframes idScratchTextPop {
      0% { opacity: 0; transform: translateY(10px) scale(0.82); }
      62% { opacity: 1; transform: translateY(-2px) scale(1.05); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    .id-scratch__coins {
      display: block;
      font-size: 24px;
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.01em;
      color: #E2A21A;
      font-variant-numeric: tabular-nums;
    }
    .id-scratch__unlocked {
      display: block;
      margin-top: 2px;
      font-size: 27px;
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0F172A;
    }
    .id-scratch__note {
      margin: 8px 0 0;
      font-size: 12.5px;
      line-height: 1.45;
      color: #475569;
    }

    .id-scratch__actions {
      display: grid;
      gap: 6px;
      margin-top: 14px;
    }
    .id-scratch__done {
      width: 100%;
      min-height: 48px;
      border: 0;
      border-radius: 14px;
      background: #1b4332;
      color: #FFFFFF;
      font: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      opacity: 0;
      transform: translateY(8px);
      transition: opacity 300ms cubic-bezier(0.22, 1, 0.36, 1) 220ms, transform 360ms cubic-bezier(0.22, 1, 0.36, 1) 220ms, background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      -webkit-tap-highlight-color: transparent;
    }
    .id-scratch.is-revealed .id-scratch__done { opacity: 1; transform: translateY(0); }
    .id-scratch__done:hover { background: #143528; }
    .id-scratch__done:active { transform: scale(0.98); }
    .id-scratch__done:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }
    .id-scratch:not(.is-revealed) .id-scratch__done { pointer-events: none; }
    .id-scratch__skip {
      min-height: 44px;
      border: 0;
      border-radius: 12px;
      background: transparent;
      color: #475569;
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .id-scratch__skip:hover { color: #0F172A; }
    .id-scratch__skip:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-scratch.is-revealed .id-scratch__skip { display: none; }

    @media (max-height: 640px) {
      .id-scratch__card { padding-top: 18px; }
      .id-scratch__tile { width: 196px; height: 196px; margin-bottom: 12px; }
      .id-scratch__coin--big { width: 78px; height: 78px; left: 52px; top: 32px; }
      .id-scratch__coin--small { width: 68px; height: 68px; left: 90px; top: 86px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .id-scratch-entry__btn,
      .id-scratch,
      .id-scratch__card,
      .id-scratch__canvas,
      .id-scratch__close,
      .id-scratch__group,
      .id-scratch__reveal,
      .id-scratch__done,
      .id-scratch__coin { transition: none !important; animation: none !important; }
      .id-scratch.is-revealed .id-scratch__coin { opacity: 1 !important; transform: none !important; }
      .id-scratch__reveal { opacity: 1 !important; transform: none !important; }
      .id-scratch__done { opacity: 1 !important; transform: none !important; }
      .id-scratch__piece { display: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function coinSvg(variant) {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <ellipse cx="50" cy="52" rx="40" ry="38" fill="#E9A21E"/>
    <ellipse cx="50" cy="46" rx="40" ry="38" fill="#F6B93B"/>
    <ellipse cx="50" cy="46" rx="29" ry="27" fill="#FFD46B"/>
    <ellipse cx="50" cy="46" rx="18" ry="16.5" fill="#F2A91F"/>
    ${variant === 'big' ? '<circle cx="76" cy="24" r="3" fill="#FFF7D6"/><path d="M30 34c6-8 14-12 22-12" stroke="#FFF2C2" stroke-width="3" fill="none" stroke-linecap="round"/>' : '<path d="M64 34c5-3 9-4 14-3" stroke="#FFF2C2" stroke-width="3" fill="none" stroke-linecap="round"/>'}
  </svg>`;
}

function entryCoinSvg() {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <ellipse cx="50" cy="52" rx="40" ry="38" fill="#E9A21E"/>
    <ellipse cx="50" cy="46" rx="40" ry="38" fill="#F6B93B"/>
    <ellipse cx="50" cy="46" rx="29" ry="27" fill="#FFD46B"/>
    <path d="M40 46h20M50 36v20" stroke="#B9770A" stroke-width="6" stroke-linecap="round"/>
  </svg>`;
}

function buildEntry() {
  const entry = document.createElement('section');
  entry.className = 'id-scratch-entry';
  entry.id = 'idScratchEntry';
  entry.setAttribute('aria-label', 'Daily reward');
  entry.innerHTML = `
    <span class="id-scratch-entry__coin" aria-hidden="true">${entryCoinSvg()}</span>
    <div class="id-scratch-entry__copy">
      <strong>Daily reward</strong>
      <span id="idScratchEntryCopy">Scratch today's gold card to reveal your coins.</span>
    </div>
    <button type="button" class="id-scratch-entry__btn" id="idScratchOpen">Scratch now</button>
  `;
  return entry;
}

function buildOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'id-scratch';
  overlay.id = 'idScratch';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `
    <div class="id-scratch__backdrop" data-scratch-close></div>
    <div class="id-scratch__confetti" id="idScratchConfetti" aria-hidden="true"></div>
    <section class="id-scratch__card" role="dialog" aria-modal="true" aria-labelledby="idScratchHeading" tabindex="-1">
      <button class="id-scratch__close" type="button" aria-label="Close reward" data-scratch-close>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
      <div class="id-scratch__tile" id="idScratchTile">
        <span class="id-scratch__coin id-scratch__coin--big" aria-hidden="true">${coinSvg('big')}</span>
        <span class="id-scratch__coin id-scratch__coin--small" aria-hidden="true">${coinSvg('small')}</span>
        <canvas class="id-scratch__canvas" id="idScratchCanvas" width="488" height="488" role="img" aria-label="Gold scratch card. Drag across it to reveal your coin reward."></canvas>
      </div>
      <div class="id-scratch__text">
        <div class="id-scratch__group id-scratch__group--before">
          <h2 class="id-scratch__hint-title" id="idScratchHeading">Scratch the card</h2>
          <p class="id-scratch__hint-sub">Drag your finger or mouse over the gold card to reveal your daily coins.</p>
        </div>
        <div class="id-scratch__group id-scratch__reveal" aria-live="polite">
          <span class="id-scratch__coins" id="idScratchCoins">57 Coins</span>
          <span class="id-scratch__unlocked" id="idScratchUnlocked">Unlocked</span>
          <p class="id-scratch__note" id="idScratchNote">Come back tomorrow to scratch another card.</p>
        </div>
      </div>
      <div class="id-scratch__actions">
        <button type="button" class="id-scratch__done" id="idScratchDone">Collect coins</button>
        <button type="button" class="id-scratch__skip" id="idScratchSkip">Reveal without scratching</button>
      </div>
    </section>
  `;
  return overlay;
}

function buildConfetti(count) {
  let html = '';
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 140 + Math.random() * 230;
    const dx = Math.round(Math.cos(angle) * dist);
    const dy = Math.round(Math.sin(angle) * dist * 0.9) - 40;
    const fall = 180 + Math.round(Math.random() * 260);
    const isStreamer = Math.random() < 0.32;
    const w = isStreamer ? 22 + Math.round(Math.random() * 16) : 8 + Math.round(Math.random() * 6);
    const h = isStreamer ? 4 : 10 + Math.round(Math.random() * 7);
    const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
    const spin = (Math.random() > 0.5 ? 1 : -1) * (260 + Math.round(Math.random() * 520));
    const dur = (1.5 + Math.random() * 1.1).toFixed(2);
    const delay = (Math.random() * 0.18).toFixed(2);
    html += `<i class="id-scratch__piece id-scratch__piece--${isStreamer ? 'streamer' : 'rect'}" style="--dx:${dx}px;--dy:${dy}px;--fall:${fall}px;--w:${w}px;--h:${h}px;--c:${color};--spin:${spin};--dur:${dur}s;--delay:${delay}s"></i>`;
  }
  return html;
}

let entryEl = null;
let overlay = null;
let canvas = null;
let ctx = null;
let scratching = false;
let lastPoint = null;
let revealed = false;
let moveCount = 0;
let claimedCoins = null;
let lastFocus = null;

function paintCoating() {
  if (!canvas || !ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#F9E3AE');
  grad.addColorStop(0.45, '#F1CC78');
  grad.addColorStop(0.7, '#F7DD9C');
  grad.addColorStop(1, '#EEC266');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft diagonal shine stripes.
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 26;
  for (let x = -h; x < w + h; x += 120) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Dashed inner border.
  ctx.save();
  ctx.strokeStyle = 'rgba(122, 79, 0, 0.34)';
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 12]);
  const r = 44;
  const pad = 26;
  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.lineTo(w - pad - r, pad);
  ctx.quadraticCurveTo(w - pad, pad, w - pad, pad + r);
  ctx.lineTo(w - pad, h - pad - r);
  ctx.quadraticCurveTo(w - pad, h - pad, w - pad - r, h - pad);
  ctx.lineTo(pad + r, h - pad);
  ctx.quadraticCurveTo(pad, h - pad, pad, h - pad - r);
  ctx.lineTo(pad, pad + r);
  ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Sparkles.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  [[110, 110, 9], [372, 138, 7], [330, 360, 8], [128, 372, 6], [396, 300, 6]].forEach(([x, y, rad]) => {
    ctx.beginPath();
    ctx.moveTo(x, y - rad * 2);
    ctx.quadraticCurveTo(x, y, x + rad * 2, y);
    ctx.quadraticCurveTo(x, y, x, y + rad * 2);
    ctx.quadraticCurveTo(x, y, x - rad * 2, y);
    ctx.quadraticCurveTo(x, y, x, y - rad * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#7a4f00';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 37px "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillText('Scratch here', w / 2, h / 2 - 14);
  ctx.font = '600 22px "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(122, 79, 0, 0.78)';
  ctx.fillText('Drag to reveal your coins', w / 2, h / 2 + 36);
}

function scratchedRatio() {
  if (!ctx || !canvas) return 0;
  const w = canvas.width;
  const h = canvas.height;
  const step = 22;
  let clear = 0;
  let total = 0;
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const alpha = data[(y * w + x) * 4 + 3];
      total += 1;
      if (alpha < 40) clear += 1;
    }
  }
  return total ? clear / total : 0;
}

function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
}

function eraseAt(point) {
  if (!ctx) return;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(point.x, point.y, 46, 0, Math.PI * 2);
  ctx.fill();
  if (lastPoint) {
    ctx.lineWidth = 92;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }
  lastPoint = point;
}

function launchConfetti() {
  if (reducedMotion) return;
  const layer = overlay.querySelector('#idScratchConfetti');
  layer.innerHTML = buildConfetti(52);
  const pieces = [...layer.children];
  // Restart the CSS animation for each new reveal.
  pieces.forEach((piece) => piece.classList.add('is-flying'));
  window.setTimeout(() => { layer.innerHTML = ''; }, 3000);
}

function updateEntryState(claim) {
  if (!entryEl) return;
  const copy = entryEl.querySelector('#idScratchEntryCopy');
  const btn = entryEl.querySelector('#idScratchOpen');
  if (claim) {
    copy.textContent = `You unlocked ${claim.coins} coins today. Come back tomorrow for more.`;
    btn.textContent = 'See reward';
  } else {
    copy.textContent = "Scratch today's gold card to reveal your coins.";
    btn.textContent = 'Scratch now';
  }
}

function reveal({ fresh }) {
  if (revealed) return;
  revealed = true;
  claimedCoins = rewardCoinsForToday();
  saveClaim(claimedCoins);
  overlay.classList.toggle('is-fresh', !!fresh);
  overlay.classList.add('is-revealed');
  overlay.querySelector('#idScratchCoins').textContent = `${claimedCoins} Coins`;
  overlay.querySelector('#idScratchUnlocked').textContent = 'Unlocked';
  overlay.querySelector('#idScratchNote').textContent = fresh
    ? 'Come back tomorrow to scratch another card.'
    : 'You already scratched today. Come back tomorrow for more.';
  overlay.querySelector('#idScratchDone').disabled = false;
  updateEntryState({ coins: claimedCoins });
  if (fresh) launchConfetti();
}

function openOverlay() {
  lastFocus = document.activeElement;
  const claim = readClaim();
  revealed = false;
  claimedCoins = claim ? claim.coins : null;
  overlay.classList.remove('is-revealed', 'is-fresh');
  overlay.querySelector('#idScratchConfetti').innerHTML = '';
  overlay.querySelector('#idScratchDone').disabled = true;
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  scratchCardReady();
  if (claim) {
    // Already claimed today: show the reward straight away.
    revealed = true;
    overlay.classList.add('is-revealed');
    overlay.querySelector('#idScratchCoins').textContent = `${claim.coins} Coins`;
    overlay.querySelector('#idScratchUnlocked').textContent = 'Unlocked';
    overlay.querySelector('#idScratchNote').textContent = 'You already scratched today. Come back tomorrow for more.';
    overlay.querySelector('#idScratchDone').disabled = false;
    updateEntryState(claim);
  } else {
    paintCoating();
    overlay.querySelector('#idScratchNote').textContent = 'Come back tomorrow to scratch another card.';
  }
  window.setTimeout(() => {
    (claim ? overlay.querySelector('#idScratchDone') : canvas)?.focus?.();
  }, reducedMotion ? 0 : 160);
}

function scratchCardReady() {
  lastPoint = null;
  moveCount = 0;
}

function closeOverlay() {
  if (!overlay.classList.contains('is-open')) return;
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  else entryEl?.querySelector('#idScratchOpen')?.focus();
}

function wireScratch() {
  canvas = overlay.querySelector('#idScratchCanvas');
  ctx = canvas.getContext('2d');
  // The canvas pointer target needs keyboard focus for accessibility.
  canvas.tabIndex = 0;

  canvas.addEventListener('pointerdown', (event) => {
    if (revealed) return;
    scratching = true;
    lastPoint = null;
    try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* synthetic events */ }
    eraseAt(pointerPos(event));
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!scratching || revealed) return;
    eraseAt(pointerPos(event));
    moveCount += 1;
    if (moveCount % 9 === 0 && scratchedRatio() >= 0.42) reveal({ fresh: true });
  });

  const stop = () => {
    if (!scratching) return;
    scratching = false;
    lastPoint = null;
    if (!revealed && scratchedRatio() >= 0.42) reveal({ fresh: true });
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('pointerleave', () => { if (!revealed) lastPoint = null; });

  // Keyboard path: arrows move a scratch brush, Space/Enter reveals.
  canvas.addEventListener('keydown', (event) => {
    if (revealed) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const last = lastPoint || { x: canvas.width / 2, y: canvas.height / 2 };
      const delta = 42;
      const next = {
        x: Math.max(0, Math.min(canvas.width, last.x + (event.key === 'ArrowRight' ? delta : event.key === 'ArrowLeft' ? -delta : 0))),
        y: Math.max(0, Math.min(canvas.height, last.y + (event.key === 'ArrowDown' ? delta : event.key === 'ArrowUp' ? -delta : 0))),
      };
      eraseAt(next);
      moveCount += 1;
      if (moveCount % 5 === 0 && scratchedRatio() >= 0.42) reveal({ fresh: true });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      reveal({ fresh: true });
    }
  });
}

function boot() {
  if (window.__idilewaScratchBooted) return;
  window.__idilewaScratchBooted = true;
  injectStyles();

  overlay = buildOverlay();
  document.body.appendChild(overlay);
  wireScratch();

  overlay.querySelectorAll('[data-scratch-close]').forEach((el) => el.addEventListener('click', closeOverlay));
  overlay.querySelector('#idScratchDone').addEventListener('click', closeOverlay);
  overlay.querySelector('#idScratchSkip').addEventListener('click', () => reveal({ fresh: true }));

  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeOverlay();
      return;
    }
    if (event.key === 'Tab') {
      const focusable = [...overlay.querySelectorAll('button, canvas')].filter((el) => el.offsetParent !== null && getComputedStyle(el).display !== 'none');
      if (!focusable.length) return;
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

  function mountEntry() {
    if (entryEl && entryEl.isConnected) return;
    const home = document.getElementById('home');
    if (!home) return;
    const hero = home.querySelector('.hero.id-hero');
    if (!hero) return;
    entryEl = buildEntry();
    hero.insertAdjacentElement('afterend', entryEl);
    updateEntryState(readClaim());
    entryEl.querySelector('#idScratchOpen').addEventListener('click', openOverlay);
  }

  function ensureEntry() {
    mountEntry();
  }

  const root = document.getElementById('main') || document.body;
  const observer = new MutationObserver(() => window.requestAnimationFrame(ensureEntry));
  observer.observe(root, { childList: true, subtree: true });
  ensureEntry();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
