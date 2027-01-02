import { fetchCreditStatus, rememberCreditStatus, spendCredits } from './creditsClient.js';
import { formatMoney, getPriceMinorUnits } from './billingCatalog.js';

// The paywall sells Family Plus, so it quotes the same GBP prices as the
// pricing page instead of a second, hand-typed set of numbers.
const PAYWALL_CURRENCY = 'GBP';
const familyMonthly = () => formatMoney(getPriceMinorUnits('family', 'monthly', PAYWALL_CURRENCY), PAYWALL_CURRENCY);
const familyYearly = () => formatMoney(getPriceMinorUnits('family', 'yearly', PAYWALL_CURRENCY), PAYWALL_CURRENCY);
const familyYearlyPerMonth = () => {
  const yearly = getPriceMinorUnits('family', 'yearly', PAYWALL_CURRENCY);
  return formatMoney(Math.round(yearly / 12), PAYWALL_CURRENCY);
};

const STYLE_ID = 'id-credits-styles';
const RING_RADIUS = 54;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CSS = `
#id-credits-meter{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2140;
  display:flex;align-items:center;gap:10px;height:48px;padding:0 16px 0 8px;border:1px solid rgba(15,23,42,.08);
  border-radius:9999px;background:#fff;color:#0F172A;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.03);
  font:600 14px/1 Nunito,system-ui,sans-serif;font-variant-numeric:tabular-nums;cursor:pointer;
  transition:transform 150ms cubic-bezier(.2,0,0,1),box-shadow 150ms cubic-bezier(.2,0,0,1)}
#id-credits-meter:hover{box-shadow:0 2px 4px rgba(0,0,0,.05),0 8px 20px rgba(0,0,0,.06)}
#id-credits-meter:active{transform:scale(.98)}
#id-credits-meter:focus-visible{outline:2px solid rgba(27,67,50,.35);outline-offset:3px}
#id-credits-meter[hidden]{display:none}
/* On mobile the tab bar owns the bottom edge, so the meter rides above it
   instead of covering Stories and More. The lift is measured in JS because the
   bar is hidden in focus mode, in the game centre and on wide screens. */
#id-credits-meter.id-meter-above-tabs{bottom:calc(16px + var(--id-meter-lift,0px))}
/* A page with its own bottom bar and composer can host the meter in its header
   instead, where it overlaps nothing at all. */
#id-credits-meter.id-meter-inline{position:static;right:auto;bottom:auto;padding:0 13px 0 6px;gap:8px;
  background:rgba(255,255,255,.92);border-color:rgba(15,23,42,.08);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 1px 2px rgba(15,23,42,.05)}
#id-credits-meter.id-meter-inline .id-meter-ring{width:26px;height:26px}
#id-credits-meter.id-meter-inline .id-meter-value{font-size:13px}
#id-credits-meter.id-meter-inline .id-meter-label{font-size:9px;letter-spacing:.01em}
#id-credits-meter .id-meter-ring{width:34px;height:34px;transform:rotate(-90deg)}
#id-credits-meter .id-meter-ring circle{fill:none;stroke-width:5;stroke-linecap:round}
#id-credits-meter .id-meter-track{stroke:#E7EDE9}
#id-credits-meter .id-meter-fill{stroke:#1b4332;transition:stroke-dashoffset 420ms cubic-bezier(.22,1,.36,1)}
#id-credits-meter .id-meter-text{display:flex;flex-direction:column;gap:2px;line-height:1}
#id-credits-meter .id-meter-value{font-size:15px;letter-spacing:-.02em}
#id-credits-meter .id-meter-label{font-size:10px;font-weight:600;letter-spacing:.01em;color:#475569}
#id-credits-meter.id-meter-low .id-meter-fill{stroke:#b08968}
#id-credits-meter.id-meter-low .id-meter-label{color:#8a5f3d}
.id-credits-backdrop{position:fixed;inset:0;z-index:2150;display:grid;place-items:center;padding:20px;
  background:rgba(9,26,18,.42);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);
  opacity:0;transition:opacity 220ms cubic-bezier(.22,1,.36,1)}
.id-credits-backdrop.id-open{opacity:1}
.id-credits-card{position:relative;width:min(420px,100%);max-height:calc(100dvh - 40px);overflow:auto;
  padding:26px 24px 22px;border-radius:22px;background:#fff;color:#0F172A;border:1px solid rgba(15,23,42,.08);
  box-shadow:0 1px 2px rgba(0,0,0,.04),0 24px 60px rgba(9,26,18,.22);
  transform:translateY(18px) scale(.96);opacity:0;
  transition:transform 520ms cubic-bezier(.22,1,.36,1),opacity 320ms cubic-bezier(.22,1,.36,1)}
.id-credits-backdrop.id-open .id-credits-card{transform:none;opacity:1}
.id-credits-close{position:absolute;top:12px;right:12px;width:44px;height:44px;display:grid;place-items:center;
  border-radius:9999px;background:transparent;color:#475569;font-size:20px;line-height:1;cursor:pointer;
  transition:background 150ms cubic-bezier(.2,0,0,1),transform 150ms cubic-bezier(.2,0,0,1)}
.id-credits-close:hover{background:#F3F4F6;color:#0F172A}
.id-credits-close:active{transform:scale(.94)}
.id-credits-close:focus-visible{outline:2px solid rgba(27,67,50,.35);outline-offset:2px}
.id-credits-orb{position:relative;width:132px;height:132px;margin:4px auto 14px;display:flex;flex-direction:column;
  align-items:center;justify-content:center;gap:3px}
.id-credits-orb svg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}
.id-credits-orb circle{fill:none;stroke-width:9;stroke-linecap:round}
.id-credits-orb .id-orb-track{stroke:#EEF2EF}
.id-credits-orb .id-orb-drain{stroke:url(#id-credits-gradient);stroke-dasharray:${RING_LENGTH};
  stroke-dashoffset:0;transition:stroke-dashoffset 1000ms cubic-bezier(.22,1,.36,1)}
.id-credits-orb-count{position:relative;font:800 30px/1 Nunito,system-ui,sans-serif;letter-spacing:-.03em;
  font-variant-numeric:tabular-nums;color:#1b4332}
.id-credits-orb-note{font:600 10px/1 Nunito,system-ui,sans-serif;
  letter-spacing:.07em;text-transform:uppercase;color:#7c8a82}
.id-credits-title{margin:0 0 8px;font:800 22px/1.25 Nunito,system-ui,sans-serif;letter-spacing:-.02em;text-align:center}
.id-credits-copy{margin:0 0 18px;font:400 15px/1.55 Nunito,system-ui,sans-serif;color:#475569;text-align:center}
.id-credits-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}
.id-credits-plan{position:relative;display:flex;flex-direction:column;gap:4px;padding:14px 14px 16px;
  border:1px solid rgba(15,23,42,.10);border-radius:16px;background:#fff;color:inherit;text-decoration:none;
  transition:border-color 150ms cubic-bezier(.2,0,0,1),transform 150ms cubic-bezier(.2,0,0,1),box-shadow 150ms cubic-bezier(.2,0,0,1);
  opacity:0;transform:translateY(10px)}
.id-credits-backdrop.id-open .id-credits-plan{animation:id-credits-rise 520ms cubic-bezier(.22,1,.36,1) forwards}
.id-credits-backdrop.id-open .id-credits-plan:nth-child(1){animation-delay:110ms}
.id-credits-backdrop.id-open .id-credits-plan:nth-child(2){animation-delay:180ms}
.id-credits-plan:hover{border-color:rgba(27,67,50,.35);box-shadow:0 1px 2px rgba(0,0,0,.04),0 6px 18px rgba(27,67,50,.08)}
.id-credits-plan:active{transform:scale(.98)}
.id-credits-plan:focus-visible{outline:2px solid rgba(27,67,50,.35);outline-offset:2px}
.id-credits-plan-tag{font:700 11px/1 Nunito,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#1b4332}
.id-credits-plan-price{font:800 20px/1.1 Nunito,system-ui,sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.id-credits-plan-price small{font-size:12px;font-weight:600;color:#475569}
.id-credits-plan-note{font:400 12px/1.35 Nunito,system-ui,sans-serif;color:#475569}
.id-credits-plan.id-plan-best{border-color:rgba(27,67,50,.28);background:linear-gradient(160deg,#F6FBF7,#fff 62%)}
.id-credits-plan.id-plan-best::after{content:"Save 2 months";position:absolute;top:-9px;right:10px;
  padding:3px 8px;border-radius:9999px;background:#1b4332;color:#fff;
  font:700 10px/1.3 Nunito,system-ui,sans-serif;letter-spacing:.03em}
.id-credits-reset{margin:0;text-align:center;font:400 13px/1.5 Nunito,system-ui,sans-serif;color:#475569}
.id-credits-reset strong{color:#0F172A;font-weight:700;font-variant-numeric:tabular-nums}
.id-credits-skip{display:block;width:100%;margin-top:10px;padding:12px;border-radius:12px;background:transparent;
  border:0;color:#475569;font:600 14px/1 Nunito,system-ui,sans-serif;cursor:pointer}
.id-credits-skip:hover{background:#F3F4F6;color:#0F172A}
.id-credits-skip:focus-visible{outline:2px solid rgba(27,67,50,.35);outline-offset:2px}
@keyframes id-credits-rise{to{opacity:1;transform:none}}
@keyframes id-credits-drift{0%{opacity:0;transform:translateY(6px) scale(.9)}
  40%{opacity:.9}100%{opacity:0;transform:translateY(-46px) scale(1.05)}}
.id-credits-spark{position:absolute;width:6px;height:6px;border-radius:9999px;background:#b08968;opacity:0;
  animation:id-credits-drift 1800ms cubic-bezier(.22,1,.36,1) forwards}
@media (max-width:420px){.id-credits-plans{grid-template-columns:1fr}.id-credits-card{padding:22px 18px 18px}}
@media (prefers-reduced-motion:reduce){
  .id-credits-backdrop,.id-credits-card,.id-credits-orb .id-orb-drain,#id-credits-meter .id-meter-fill{transition:none!important}
  .id-credits-backdrop.id-open .id-credits-plan{animation:none!important;opacity:1!important;transform:none!important}
  .id-credits-spark{display:none}
}
`;

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function formatRemaining(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'a moment';
  const minutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours <= 0) return `${rest} min`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function countdownTo(iso) {
  const target = Date.parse(iso || '');
  if (!Number.isFinite(target)) return '';
  return formatRemaining(target - Date.now());
}

let meter = null;
let latestStatus = null;
const TAB_GAP = 14;

// The heritage library and its story pages sit in the Explore tab. The credit
// pill would rest on that tab on a phone, so those pages hide it.
const HERITAGE_ROUTES = new Set([
  'heritage-library', 'oral_genre', 'oriki', 'owe', 'owe_add',
  'owe_detail', 'owe_story', 'owe_reflection', 'voices', 'keepers',
]);

/** True when the visitor is on the heritage library or one of its story pages. */
function onHeritageSurface() {
  if (typeof window === 'undefined') return false;
  const hash = String(window.location.hash || '').replace(/^#\/?/, '').split(/[?/]/)[0];
  if (HERITAGE_ROUTES.has(hash)) return true;
  const path = String(window.location.pathname || '').replace(/\.html$/, '').replace(/^\/+/, '');
  return HERITAGE_ROUTES.has(path);
}

/** A page can offer a header slot instead of the fixed bottom-right corner. */
function meterHost() {
  if (typeof document === 'undefined') return null;
  return document.querySelector('[data-credits-meter-host]');
}

/**
 * Keeps the meter clear of whatever owns the bottom edge: a page that offers a
 * header slot takes the meter there, otherwise the fixed pill rides above the
 * tab bar so it never covers a tab.
 */
function syncMeterLift() {
  if (!meter) return;
  const host = meterHost();
  if (host) {
    if (meter.parentElement !== host) host.append(meter);
    meter.classList.add('id-meter-inline');
    meter.classList.remove('id-meter-above-tabs');
    meter.style.setProperty('--id-meter-lift', '0px');
    return;
  }
  // A route change can delete the header that hosted the meter, so a detached
  // meter comes home to the body instead of vanishing.
  if (meter.classList.contains('id-meter-inline') || !meter.isConnected) {
    meter.classList.remove('id-meter-inline');
    document.body.append(meter);
  }
  const bar = document.querySelector('.app-tabbar');
  const shown = bar && getComputedStyle(bar).display !== 'none';
  const height = shown ? Math.round(bar.getBoundingClientRect().height) : 0;
  if (height > 0) {
    meter.classList.add('id-meter-above-tabs');
    meter.style.setProperty('--id-meter-lift', `${height + TAB_GAP}px`);
  } else {
    meter.classList.remove('id-meter-above-tabs');
    meter.style.setProperty('--id-meter-lift', '0px');
  }
}

let tabBarWatched = false;

/** The shell mounts the tab bar after this module, so wait for it once. */
function watchTabBar() {
  if (tabBarWatched || typeof window === 'undefined') return;
  tabBarWatched = true;
  window.addEventListener('resize', syncMeterLift);
  window.addEventListener('orientationchange', syncMeterLift);
  // Re-place the meter after the next page has painted its own header.
  const replaceAfterRoute = () => window.requestAnimationFrame(syncMeterLift);
  window.addEventListener('hashchange', replaceAfterRoute);
  window.addEventListener('popstate', replaceAfterRoute);

  const attach = () => {
    const bar = document.querySelector('.app-tabbar');
    if (!bar) return false;
    if (typeof ResizeObserver === 'function') new ResizeObserver(syncMeterLift).observe(bar);
    syncMeterLift();
    return true;
  };
  if (attach()) return;

  // Stop watching after a few seconds: pages without a tab bar should not pay
  // for a querySelector on every DOM change.
  let observer = null;
  const timer = setTimeout(() => observer?.disconnect(), 10_000);
  observer = new MutationObserver(() => {
    if (!attach()) return;
    clearTimeout(timer);
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

function renderMeter(status) {
  if (!status?.applies || status.unlimited) {
    latestStatus = null;
    if (meter) meter.remove();
    meter = null;
    return;
  }
  const remaining = Number(status.remaining);
  const limit = Number(status.limit || 1000);
  // Never paint a balance the server did not send.
  if (!Number.isFinite(remaining)) return;
  latestStatus = status;
  const fraction = Math.max(Math.min(remaining / limit, 1), 0);

  if (!meter) {
    meter = document.createElement('button');
    meter.id = 'id-credits-meter';
    meter.type = 'button';
    meter.innerHTML = '<svg class="id-meter-ring" viewBox="0 0 40 40" aria-hidden="true">'
      + '<circle class="id-meter-track" cx="20" cy="20" r="16"></circle>'
      + '<circle class="id-meter-fill" cx="20" cy="20" r="16"></circle></svg>'
      + '<span class="id-meter-text"><span class="id-meter-value"></span>'
      + '<span class="id-meter-label">Credits left</span></span>';
    // Read the balance when it is opened, not when the meter was built.
    meter.addEventListener('click', openCreditsPanel);
    document.body.append(meter);
    watchTabBar();
  }
  const ring = meter.querySelector('.id-meter-fill');
  const circumference = 2 * Math.PI * 16;
  ring.style.strokeDasharray = String(circumference);
  ring.style.strokeDashoffset = String(circumference * (1 - fraction));
  meter.querySelector('.id-meter-value').textContent = remaining.toLocaleString('en-US');
  meter.classList.toggle('id-meter-low', fraction <= 0.2);
  meter.setAttribute('aria-label', `${remaining} of ${limit} learning credits left today. Open for details.`);
  meter.hidden = onHeritageSurface();
  syncMeterLift();
}

/**
 * The meter opens the balance, never the paywall: a learner who has not spent
 * anything should read what they have, not "you used all 1,000 credits".
 */
function openCreditsPanel() {
  const status = latestStatus;
  if (status?.applies && !status.unlimited && Number.isFinite(Number(status.remaining))) {
    openPaywall(status);
    return;
  }
  fetchCreditStatus().then((fresh) => {
    if (!fresh?.applies || fresh.unlimited) return;
    if (!Number.isFinite(Number(fresh.remaining))) return;
    rememberCreditStatus(fresh);
    renderMeter(fresh);
    openPaywall(fresh);
  });
}

let paywall = null;
let paywallTimer = null;

function closePaywall() {
  if (!paywall) return;
  const closing = paywall;
  paywall = null;
  clearInterval(paywallTimer);
  closing.classList.remove('id-open');
  const finish = () => {
    closing.remove();
    if (closing.dataset.returnFocus) {
      const target = document.getElementById(closing.dataset.returnFocus);
      if (target && typeof target.focus === 'function') target.focus();
    }
  };
  if (reducedMotion()) finish();
  else setTimeout(finish, 240);
}

function openPaywall(status) {
  if (paywall || typeof document === 'undefined') return;
  const limit = Number(status?.limit || 1000);
  const remaining = Number(status?.remaining);
  // No balance means no card: a wrong number is worse than no card.
  if (!Number.isFinite(remaining)) return;
  injectStyles();
  const resetsAt = status?.resetsAt || '';
  const finished = remaining <= 0;
  const used = Math.max(limit - remaining, 0);
  const title = finished
    ? 'That is today&rsquo;s learning credits finished'
    : `${remaining.toLocaleString('en-US')} credits ready for today`;
  const copy = finished
    ? `You used all ${limit.toLocaleString('en-US')} credits across voice lessons, AI conversation,
        coding, the development centre and the game centre. A fresh
        ${limit.toLocaleString('en-US')} arrive at midnight &mdash; or a grown-up can switch on unlimited learning.`
    : `Every learner starts the day with ${limit.toLocaleString('en-US')} credits for voice lessons,
        AI conversation, coding, the development centre and the game centre.`
      + (used > 0 ? ` You have used ${used.toLocaleString('en-US')} today.` : ' Nothing has been spent yet today.');
  const resetLine = finished
    ? `Credits come back in <strong data-credits-countdown>${countdownTo(resetsAt) || 'a few hours'}</strong>.`
    : `Fresh credits in <strong data-credits-countdown>${countdownTo(resetsAt) || 'a few hours'}</strong>.`;
  const skipLabel = finished ? 'Keep looking around' : 'Back to learning';

  const backdrop = document.createElement('div');
  backdrop.className = 'id-credits-backdrop';
  backdrop.dataset.creditsPaywall = 'true';
  backdrop.innerHTML = `
    <div class="id-credits-card" role="dialog" aria-modal="true" aria-labelledby="id-credits-title" aria-describedby="id-credits-copy">
      <button class="id-credits-close" type="button" aria-label="Close">&#10005;</button>
      <div class="id-credits-orb">
        <svg viewBox="0 0 128 128" aria-hidden="true">
          <defs>
            <linearGradient id="id-credits-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#1b4332"></stop>
              <stop offset="100%" stop-color="#b08968"></stop>
            </linearGradient>
          </defs>
          <circle class="id-orb-track" cx="64" cy="64" r="${RING_RADIUS}"></circle>
          <circle class="id-orb-drain" cx="64" cy="64" r="${RING_RADIUS}"></circle>
        </svg>
        <span class="id-credits-orb-count" data-orb-count>${remaining.toLocaleString('en-US')}</span>
        <span class="id-credits-orb-note">left today</span>
      </div>
      <h2 class="id-credits-title" id="id-credits-title">${title}</h2>
      <p class="id-credits-copy" id="id-credits-copy">${copy}</p>
      <div class="id-credits-plans">
        <a class="id-credits-plan" href="/payment.html?plan=family&amp;billing=monthly&amp;currency=${PAYWALL_CURRENCY}">
          <span class="id-credits-plan-tag">Family Plus · Monthly</span>
          <span class="id-credits-plan-price">${familyMonthly()}<small>/month</small></span>
          <span class="id-credits-plan-note">Up to 3 learners, cancel anytime</span>
        </a>
        <a class="id-credits-plan id-plan-best" href="/payment.html?plan=family&amp;billing=yearly&amp;currency=${PAYWALL_CURRENCY}">
          <span class="id-credits-plan-tag">Family Plus · Yearly</span>
          <span class="id-credits-plan-price">${familyYearly()}<small>/year</small></span>
          <span class="id-credits-plan-note">Works out at ${familyYearlyPerMonth()} a month</span>
        </a>
      </div>
      <p class="id-credits-reset">${resetLine}</p>
      <button class="id-credits-skip" type="button">${skipLabel}</button>
    </div>`;

  const close = () => closePaywall();
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector('.id-credits-close').addEventListener('click', close);
  backdrop.querySelector('.id-credits-skip').addEventListener('click', close);
  backdrop.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...backdrop.querySelectorAll('a[href],button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  const active = document.activeElement;
  if (active && active.id) backdrop.dataset.returnFocus = active.id;
  document.body.append(backdrop);
  paywall = backdrop;

  // Two frames so the opening transition has a starting state to move from.
  requestAnimationFrame(() => requestAnimationFrame(() => backdrop.classList.add('id-open')));

  const drain = backdrop.querySelector('.id-orb-drain');
  const count = backdrop.querySelector('[data-orb-count]');
  const startFraction = Math.max(Math.min(remaining / limit, 1), 0);

  // The ring shows what is actually left, so a learner with credits sees a full
  // circle instead of watching their balance drain to nothing.
  drain.style.strokeDashoffset = String(RING_LENGTH * (1 - startFraction));
  count.textContent = remaining.toLocaleString('en-US');

  if (!reducedMotion() && finished) {
    requestAnimationFrame(() => {
      drain.style.strokeDashoffset = String(RING_LENGTH);
    });
    const orb = backdrop.querySelector('.id-credits-orb');
    for (let index = 0; index < 5; index += 1) {
      const spark = document.createElement('span');
      spark.className = 'id-credits-spark';
      spark.style.left = `${44 + Math.random() * 40}px`;
      spark.style.top = `${70 + Math.random() * 20}px`;
      spark.style.animationDelay = `${400 + index * 130}ms`;
      orb.append(spark);
    }
  }

  const updateCountdown = () => {
    const node = backdrop.querySelector('[data-credits-countdown]');
    if (!node) return;
    const text = countdownTo(resetsAt);
    if (text) node.textContent = text;
  };
  updateCountdown();
  paywallTimer = setInterval(updateCountdown, 30_000);

  const firstAction = backdrop.querySelector('.id-credits-close');
  if (firstAction) setTimeout(() => firstAction.focus(), reducedMotion() ? 0 : 180);
}

let started = false;

/** Mounts the meter and listens for any feature that runs out of credits. */
export function startCreditsExperience() {
  if (started || typeof window === 'undefined') return;
  started = true;
  injectStyles();

  window.addEventListener('idilewa:credits-exhausted', (event) => {
    const detail = event.detail || {};
    const credits = detail.credits;
    if (credits && Number.isFinite(Number(credits.remaining))) {
      renderMeter({ ...credits, applies: true });
      openPaywall(credits);
      return;
    }
    // A 402 without a balance still means the day is spent.
    const base = latestStatus || { limit: 1000, resetsAt: '' };
    const spent = { ...base, applies: true, unlimited: false, remaining: 0 };
    renderMeter(spent);
    openPaywall(spent);
  });
  window.addEventListener('idilewa:credits-changed', (event) => {
    if (event.detail) renderMeter(event.detail);
  });
  // Hide the meter on the heritage library, and bring it back on leaving.
  window.addEventListener('hashchange', () => {
    if (!meter) return;
    meter.hidden = onHeritageSurface();
    syncMeterLift();
  });

  const refresh = async () => {
    const status = await fetchCreditStatus();
    // A spend or exhaustion event can answer while this request is in flight;
    // an "no credits here" reply must not wipe the balance it already showed.
    if (!status?.applies && latestStatus) return;
    rememberCreditStatus(status);
    renderMeter(status);
  };

  refresh();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

// The game centre is a plain inline script, so it needs a small bridge rather
// than an import. It asks for a credit before each run.
if (typeof window !== 'undefined') {
  window.idilewaCredits = { status: fetchCreditStatus, spend: spendCredits };
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startCreditsExperience, { once: true });
  } else {
    startCreditsExperience();
  }
}

export { closePaywall, openPaywall };

/** Called after a page paints a header slot, so the meter can move into it. */
export function syncCreditsMeterPlacement() {
  syncMeterLift();
}
