const STORAGE_KEY = 'idilewa-avatar-choice';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const AVATARS = [
  { id: 'ayo', name: 'Ayo', bg: '#e6f6e8', skin: '#8d5524', hair: '#1b1b1b', top: '#1b4332', trim: '#f0ad28' },
  { id: 'zuri', name: 'Zuri', bg: '#fff1e0', skin: '#c68642', hair: '#2b1b12', top: '#b08968', trim: '#fff1e0' },
  { id: 'kemi', name: 'Kemi', bg: '#e8f0ff', skin: '#f1c27d', hair: '#1b1b1b', top: '#4052d6', trim: '#f0ad28' },
];

function avatarSvg(avatar) {
  return `<svg class="id-avatar-art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <circle cx="60" cy="60" r="60" fill="${avatar.bg}"/>
    <path d="M14 120c3-25 20-37 46-37s43 12 46 37" fill="${avatar.top}"/>
    <path d="M40 96c6 6 14 9 20 9s14-3 20-9" stroke="${avatar.trim}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="60" cy="54" r="25" fill="${avatar.skin}"/>
    <path d="M34 50c-1-19 11-31 26-31s27 12 26 31c-7-8-16-11-26-11s-19 3-26 11Z" fill="${avatar.hair}"/>
    <circle cx="50" cy="56" r="3.2" fill="#1b1b1b"/>
    <circle cx="70" cy="56" r="3.2" fill="#1b1b1b"/>
    <path d="M51 66c5 5 13 5 18 0" stroke="#7a3b2e" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`;
}

function readChoice() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return AVATARS.some((item) => item.id === saved) ? saved : '';
  } catch (error) {
    return '';
  }
}

function writeChoice(id) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch (error) {
    // Storage can be blocked; the avatar still applies for this view.
  }
}

function injectStyles() {
  if (document.getElementById('id-avatar-sheet-style')) return;
  const style = document.createElement('style');
  style.id = 'id-avatar-sheet-style';
  style.textContent = `
    .id-avatar-trigger { cursor: pointer; }
    .id-avatar-trigger:focus-visible { outline: 3px solid #b08968; outline-offset: 3px; }
    .id-avatar-trigger .id-avatar-art { width: 100%; height: 100%; display: block; border-radius: 50%; }
    .id-avatar-overlay {
      position: fixed;
      inset: 0;
      z-index: 99990;
      background: rgba(15, 23, 42, 0.45);
      opacity: 0;
      pointer-events: none;
      transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-avatar-overlay.is-open { opacity: 1; pointer-events: auto; }
    .id-avatar-sheet {
      position: fixed;
      z-index: 99995;
      left: 50%;
      bottom: 0;
      width: min(480px, 100%);
      max-height: 88dvh;
      overflow-y: auto;
      padding: 10px 22px max(22px, env(safe-area-inset-bottom));
      border-radius: 26px 26px 0 0;
      background: #FFFFFF;
      color: #0F172A;
      box-shadow: 0 -18px 50px rgba(15, 23, 42, 0.2);
      transform: translate(-50%, 108%);
      transition: transform 520ms cubic-bezier(0.34, 1.45, 0.64, 1);
      text-align: center;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
    }
    .id-avatar-sheet.is-open { transform: translate(-50%, 0); }
    .id-avatar-handle {
      width: 44px;
      height: 5px;
      margin: 0 auto 14px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.16);
    }
    .id-avatar-sheet h2 { margin: 0 0 6px; font-size: 22px; letter-spacing: -0.02em; }
    .id-avatar-sheet p { margin: 0 auto 18px; max-width: 30ch; color: #475569; font-size: 14px; line-height: 1.5; }
    .id-avatar-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; }
    .id-avatar-option {
      padding: 8px 6px 10px;
      border: 2px solid transparent;
      border-radius: 18px;
      background: #F3F4F6;
      color: #0F172A;
      cursor: pointer;
      display: grid;
      justify-items: center;
      gap: 6px;
      transition: border-color 180ms ease, background-color 180ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-avatar-option:hover { background: #eef3ef; }
    .id-avatar-option:active { transform: scale(0.97); }
    .id-avatar-option:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-avatar-option[aria-pressed="true"] { border-color: #1b4332; background: #eef8eb; }
    .id-avatar-option .id-avatar-art { width: 72px; height: 72px; display: block; border-radius: 50%; }
    .id-avatar-option strong { font-size: 13px; font-weight: 800; }
    .id-avatar-sheet.is-open .id-avatar-option { animation: idAvatarPop 460ms cubic-bezier(0.34, 1.56, 0.64, 1) both; }
    .id-avatar-sheet.is-open .id-avatar-option:nth-child(2) { animation-delay: 70ms; }
    .id-avatar-sheet.is-open .id-avatar-option:nth-child(3) { animation-delay: 140ms; }
    @keyframes idAvatarPop {
      from { opacity: 0; transform: translateY(14px) scale(0.86); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .id-avatar-start {
      width: 100%;
      min-height: 52px;
      border: 0;
      border-radius: 9999px;
      background: linear-gradient(130deg, #1b4332, #087a3b);
      color: #FFFFFF;
      font-weight: 800;
      font-size: 16px;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(27, 67, 50, 0.24);
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-avatar-start:hover { box-shadow: 0 10px 24px rgba(27, 67, 50, 0.3); }
    .id-avatar-start:active { transform: scale(0.98); }
    .id-avatar-start:focus-visible { outline: 2px solid #1b4332; outline-offset: 3px; }
    .id-avatar-later {
      min-height: 44px;
      margin-top: 8px;
      padding: 0 16px;
      border: 0;
      background: transparent;
      color: #475569;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .id-avatar-later:hover { color: #0F172A; text-decoration: underline; }
    .id-avatar-later:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; border-radius: 8px; }
    @media (prefers-reduced-motion: reduce) {
      .id-avatar-overlay,
      .id-avatar-sheet,
      .id-avatar-option,
      .id-avatar-start { transition: none; }
      .id-avatar-sheet.is-open .id-avatar-option { animation: none; }
    }
  `;
  document.head.appendChild(style);
}

function setup() {
  if (document.getElementById('idAvatarSheet')) return;
  injectStyles();

  const overlay = document.createElement('div');
  overlay.className = 'id-avatar-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const sheet = document.createElement('section');
  sheet.id = 'idAvatarSheet';
  sheet.className = 'id-avatar-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'idAvatarTitle');
  sheet.innerHTML = `
    <div class="id-avatar-handle" aria-hidden="true"></div>
    <h2 id="idAvatarTitle">Create your avatar</h2>
    <p>Pick a look that feels like you.</p>
    <div class="id-avatar-options" role="group" aria-label="Avatar choices">
      ${AVATARS.map((avatar, index) => `<button class="id-avatar-option" type="button" data-avatar-id="${avatar.id}" aria-pressed="${index === 0}">
        ${avatarSvg(avatar)}
        <strong>${avatar.name}</strong>
      </button>`).join('')}
    </div>
    <button class="id-avatar-start" type="button" data-avatar-start>Start</button>
    <button class="id-avatar-later" type="button" data-avatar-later>Maybe Later</button>
  `;
  document.body.append(overlay, sheet);

  const options = Array.from(sheet.querySelectorAll('[data-avatar-id]'));
  let selectedId = AVATARS[0].id;
  let lastTrigger = null;

  function select(id) {
    selectedId = AVATARS.some((item) => item.id === id) ? id : AVATARS[0].id;
    options.forEach((option) => {
      const active = option.dataset.avatarId === selectedId;
      option.setAttribute('aria-pressed', String(active));
      if (active && !reducedMotion) {
        option.animate(
          [{ transform: 'scale(0.94)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }],
          { duration: 280, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
        );
      }
    });
  }

  function open(trigger) {
    lastTrigger = trigger;
    const saved = readChoice();
    select(saved || AVATARS[0].id);
    overlay.classList.add('is-open');
    sheet.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => sheet.querySelector('[data-avatar-start]')?.focus(), reducedMotion ? 0 : 300);
  }

  function close() {
    overlay.classList.remove('is-open');
    sheet.classList.remove('is-open');
    document.body.style.overflow = '';
    lastTrigger?.focus?.();
  }

  function applyAvatar(id) {
    const avatar = AVATARS.find((item) => item.id === id) || AVATARS[0];
    document.querySelectorAll('.profile-photo-wrap .profile-avatar').forEach((node) => {
      if (node.querySelector('img')) return;
      node.innerHTML = avatarSvg(avatar);
      node.dataset.idAvatarChoice = avatar.id;
    });
  }

  function syncProfileAvatars() {
    document.querySelectorAll('.profile-photo-wrap .profile-avatar').forEach((node) => {
      if (node.querySelector('img')) {
        delete node.dataset.idAvatarChoice;
        return;
      }
      const saved = readChoice();
      if (saved && node.dataset.idAvatarChoice !== saved) {
        node.innerHTML = avatarSvg(AVATARS.find((item) => item.id === saved));
        node.dataset.idAvatarChoice = saved;
      }
      node.classList.add('id-avatar-trigger');
      node.setAttribute('role', 'button');
      node.setAttribute('tabindex', '0');
      node.setAttribute('aria-label', saved ? 'Change your avatar' : 'Create your avatar');
    });
  }

  options.forEach((option) => {
    option.addEventListener('click', () => select(option.dataset.avatarId));
  });
  sheet.querySelector('[data-avatar-start]').addEventListener('click', () => {
    writeChoice(selectedId);
    applyAvatar(selectedId);
    syncProfileAvatars();
    close();
  });
  sheet.querySelector('[data-avatar-later]').addEventListener('click', close);
  overlay.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sheet.classList.contains('is-open')) close();
  });

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('.profile-photo-wrap .profile-avatar');
    if (!trigger || trigger.querySelector('img')) return;
    event.preventDefault();
    open(trigger);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const trigger = event.target.closest?.('.profile-photo-wrap .profile-avatar');
    if (!trigger || trigger.querySelector('img')) return;
    event.preventDefault();
    open(trigger);
  });

  const root = document.getElementById('main') || document.body;
  const observer = new MutationObserver(() => {
    window.requestAnimationFrame(syncProfileAvatars);
  });
  observer.observe(root, { childList: true, subtree: true });
  syncProfileAvatars();
}

function boot() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
}

boot();
