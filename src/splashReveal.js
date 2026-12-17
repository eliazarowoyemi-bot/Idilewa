const SPLASH_DURATION_MS = 2200;
function markSvg() {
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <circle class="id-splash__ring" cx="32" cy="32" r="27" fill="none" stroke="#FFFFFF" stroke-width="5.5" pathLength="1" stroke-linecap="round" transform="rotate(-90 32 32)"/>
    <path class="id-splash__leaf" d="M24 39 C23 30, 30 24, 40 23 C41 32, 34 40, 24 39 Z" fill="#FFFFFF"/>
    <path class="id-splash__leaf" d="M26 37 C29 33, 33 29.5, 37 26.5" fill="none" stroke="#07130E" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}

function ensureOverlay() {
  let overlay = document.getElementById('idSplash');
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'id-splash';
  overlay.id = 'idSplash';
  overlay.setAttribute('role', 'presentation');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `<div class="id-splash__brand">
    <span class="id-splash__mark">${markSvg()}</span>
    <span class="id-splash__word id-splash__title">Ìdíléwa</span>
  </div>`;
  document.body.prepend(overlay);
  return overlay;
}

function releaseLock() {
  document.documentElement.classList.remove('id-splash-lock');
}

function hasExistingUser() {
  try {
    return Boolean(window.localStorage && window.localStorage.getItem('idilewa_auth_user'));
  } catch (error) {
    return false;
  }
}

function goToSignIn() {
  try {
    window.location.assign('/parents.html#/parent-login');
  } catch (error) {
    window.location.href = '/parents.html#/parent-login';
  }
}

function run() {
  if (!document.body) return;
  const overlay = ensureOverlay();
  const timers = [];
  let finished = false;

  const later = (fn, ms) => {
    timers.push(window.setTimeout(fn, ms));
  };

  function finish(skipped) {
    if (finished) return;
    finished = true;
    timers.forEach((id) => window.clearTimeout(id));
    overlay.classList.add(skipped ? 'is-skip' : 'is-exiting');
    window.setTimeout(() => {
      overlay.remove();
      releaseLock();
      if (hasExistingUser()) {
        goToSignIn();
      }
    }, skipped ? 220 : 620);
    releaseLock();
    if (hasExistingUser() && skipped) {
      goToSignIn();
    }
  }

  // Brand splash is a welcome (about 2.2s) and never a gate; redirect existing users after it.
  later(() => finish(false), SPLASH_DURATION_MS);

  overlay.addEventListener('click', () => finish(true), { once: true });
  const onKey = (event) => {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      window.removeEventListener('keydown', onKey, true);
      finish(true);
    }
  };
  window.addEventListener('keydown', onKey, true);
  later(() => window.removeEventListener('keydown', onKey, true), SPLASH_DURATION_MS + 100);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', run, { once: true });
} else {
  run();
}