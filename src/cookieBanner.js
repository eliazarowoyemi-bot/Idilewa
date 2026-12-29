import './cookieBanner.css';

const STORAGE_KEY = 'idilewa.cookie-consent';
const BANNER_ID = 'idilewa-cookie-banner';

function getConsent() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch (_) {
    return null;
  }
}

function setConsent(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch (_) {
    /* Storage may be blocked; the banner simply stays dismissed for this page. */
  }
  window.dispatchEvent(new CustomEvent('idilewa:cookie-consent', { detail: { value } }));
}

function removeBanner() {
  document.getElementById(BANNER_ID)?.remove();
}

function showBanner() {
  if (document.getElementById(BANNER_ID)) return;
  const banner = document.createElement('aside');
  banner.id = BANNER_ID;
  banner.className = 'idilewa-cookie-banner';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-live', 'polite');
  banner.setAttribute('aria-label', 'Cookie choices');
  banner.innerHTML = `
    <p>Ìdíléwa uses essential cookies to keep you signed in and remember your choices. Analytics cookies are off by default. Read our <a href="/cookie-policy.html">Cookie Policy</a>.</p>
    <div class="idilewa-cookie-actions">
      <button type="button" class="idilewa-cookie-accept" data-cookie-choice="accepted">Accept</button>
      <button type="button" data-cookie-choice="rejected">Reject non-essential</button>
    </div>
  `;
  banner.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-cookie-choice]') : null;
    if (!target) return;
    const choice = target.getAttribute('data-cookie-choice');
    if (choice !== 'accepted' && choice !== 'rejected') return;
    setConsent(choice);
    removeBanner();
  });
  document.body.append(banner);
}

function init() {
  if (getConsent()) return;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showBanner, { once: true });
  } else {
    showBanner();
  }
}

init();

export function getCookieConsent() {
  return getConsent();
}
