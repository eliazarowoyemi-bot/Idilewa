const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const QUICK_ACTIONS = [
  { icon: '📖', label: 'Story', hint: 'Tell a tale', href: '/creative-studio.html' },
  { icon: '🎮', label: 'Game', hint: 'Build a game', href: '/development-center.html' },
  { icon: '🎨', label: 'Drawing', hint: 'Sketch ideas', href: '/creative-studio.html' },
  { icon: '🎵', label: 'Song', hint: 'Sing a song', href: '/voice_lessons.html' },
  { icon: '💻', label: 'Code', hint: 'Write code', href: '/development-center.html' },
  { icon: '🎤', label: 'Voice', hint: 'Practice sounds', href: '/voice_lessons.html' },
  { icon: '🧩', label: 'Quiz', hint: 'Test yourself', href: '/?view=academy' },
  { icon: '🌍', label: 'Explore', hint: 'Discover culture', href: '/heritage-library' },
];

const IDEAS = [
  { icon: '🦁', title: 'A Yorùbá story about a clever tortoise', hint: 'Story · 5 minutes', href: '/creative-studio.html' },
  { icon: '🔢', title: 'A counting game in Igbo', hint: 'Game · 8 minutes', href: '/?view=academy' },
  { icon: '🎶', title: 'A greeting song for the morning', hint: 'Song · 4 minutes', href: '/voice_lessons.html' },
];

function injectStyles() {
  if (document.getElementById('id-create-sheet-style')) return;
  const style = document.createElement('style');
  style.id = 'id-create-sheet-style';
  style.textContent = `
    .id-create-fab {
      position: fixed;
      z-index: 9000;
      right: max(16px, env(safe-area-inset-right));
      bottom: max(18px, calc(env(safe-area-inset-bottom) + 14px));
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 52px;
      padding: 0 20px;
      border: 0;
      border-radius: 9999px;
      background: linear-gradient(130deg, #1b4332, #087a3b);
      color: #fff;
      font-weight: 800;
      font-size: 15px;
      box-shadow: 0 10px 26px rgba(15, 23, 42, 0.22);
      cursor: pointer;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), box-shadow 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-create-fab:hover { box-shadow: 0 12px 30px rgba(15, 23, 42, 0.28); }
    .id-create-fab:active { transform: scale(0.98); }
    .id-create-fab:focus-visible { outline: 3px solid #b08968; outline-offset: 3px; }
    .id-create-fab svg { width: 18px; height: 18px; }

    .id-create-overlay {
      position: fixed;
      inset: 0;
      z-index: 9200;
      background: rgba(15, 23, 42, 0.44);
      opacity: 0;
      pointer-events: none;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-create-overlay.is-open { opacity: 1; pointer-events: auto; }

    .id-create-sheet {
      position: fixed;
      z-index: 9300;
      left: 50%;
      bottom: 0;
      width: min(560px, 100%);
      max-height: 88dvh;
      overflow-y: auto;
      padding: 10px 20px max(20px, env(safe-area-inset-bottom));
      border-radius: 22px 22px 0 0;
      background: #FAFAF9;
      color: #0F172A;
      box-shadow: 0 -18px 50px rgba(15, 23, 42, 0.18);
      transform: translate(-50%, 104%);
      transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
    }
    .id-create-sheet.is-open { transform: translate(-50%, 0); }
    .id-create-handle {
      width: 44px;
      height: 5px;
      margin: 0 auto 12px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.16);
    }
    .id-create-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .id-create-head h2 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .id-create-cancel {
      min-height: 44px;
      padding: 0 16px;
      border: 1px solid rgba(15, 23, 42, 0.12);
      border-radius: 9999px;
      background: #fff;
      color: #475569;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-create-cancel:hover { background: #F3F4F6; }
    .id-create-cancel:active { transform: scale(0.98); }
    .id-create-cancel:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }

    .id-create-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .id-create-action {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 66px;
      padding: 11px 12px;
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 16px;
      background: #fff;
      color: #0F172A;
      text-decoration: none;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.03);
      transition: border-color 150ms ease, transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-create-action:hover { border-color: #b08968; transform: translateY(-1px); }
    .id-create-action:active { transform: scale(0.98); }
    .id-create-action:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; }
    .id-create-action span { display: grid; place-items: center; width: 38px; height: 38px; flex: 0 0 auto; border-radius: 12px; background: #F3F4F6; font-size: 20px; }
    .id-create-action strong { display: block; font-size: 14px; line-height: 1.2; }
    .id-create-action small { display: block; margin-top: 2px; color: #475569; font-size: 12px; }

    .id-create-extra {
      overflow: hidden;
      max-height: 0;
      opacity: 0;
      transition: max-height 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease;
    }
    .id-create-extra.is-open { max-height: 420px; opacity: 1; }
    .id-create-extra .id-create-grid { padding-top: 10px; }

    .id-create-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      margin: 10px 0 2px;
      padding: 0 4px;
      border: 0;
      background: transparent;
      color: #1b4332;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
    }
    .id-create-toggle:focus-visible { outline: 2px solid #1b4332; outline-offset: 2px; border-radius: 8px; }
    .id-create-toggle svg { width: 16px; height: 16px; transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1); }
    .id-create-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }

    .id-create-ideas { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 8px; }
    .id-create-ideas li a {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 11px 12px;
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 14px;
      background: #fff;
      color: #0F172A;
      text-decoration: none;
    }
    .id-create-ideas li a:hover { border-color: #b08968; }
    .id-create-ideas li a > span { font-size: 20px; }
    .id-create-ideas strong { display: block; font-size: 13px; font-weight: 700; }
    .id-create-ideas small { display: block; margin-top: 2px; color: #475569; font-size: 12px; }

    @media (prefers-reduced-motion: reduce) {
      .id-create-overlay,
      .id-create-sheet,
      .id-create-extra,
      .id-create-toggle svg,
      .id-create-fab,
      .id-create-action { transition: none; }
    }
  `;
  document.head.appendChild(style);
}

function buildSheet() {
  injectStyles();

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'id-create-fab';
  fab.setAttribute('aria-haspopup', 'dialog');
  fab.setAttribute('aria-controls', 'idCreateSheet');
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Create';

  const overlay = document.createElement('div');
  overlay.className = 'id-create-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const sheet = document.createElement('section');
  sheet.id = 'idCreateSheet';
  sheet.className = 'id-create-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'idCreateTitle');
  sheet.innerHTML = `
    <div class="id-create-handle" aria-hidden="true"></div>
    <div class="id-create-head">
      <h2 id="idCreateTitle">Create something new</h2>
      <button class="id-create-cancel" type="button" data-create-cancel>Cancel</button>
    </div>
    <div class="id-create-grid">
      ${QUICK_ACTIONS.slice(0, 4).map(actionTile).join('')}
    </div>
    <div class="id-create-extra" id="idCreateExtra">
      <div class="id-create-grid">
        ${QUICK_ACTIONS.slice(4).map(actionTile).join('')}
      </div>
    </div>
    <button class="id-create-toggle" type="button" id="idCreateToggle" aria-expanded="false" aria-controls="idCreateExtra">
      <span>See all</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <ul class="id-create-ideas" aria-label="Ideas for you">
      ${IDEAS.map((idea) => `<li><a href="${idea.href}"><span aria-hidden="true">${idea.icon}</span><span><strong>${idea.title}</strong><small>${idea.hint}</small></span></a></li>`).join('')}
    </ul>
  `;

  document.body.append(overlay, sheet, fab);

  const extra = sheet.querySelector('#idCreateExtra');
  const toggle = sheet.querySelector('#idCreateToggle');
  const toggleLabel = toggle.querySelector('span');

  function setExpanded(expanded) {
    extra.classList.toggle('is-open', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggleLabel.textContent = expanded ? 'See less' : 'See all';
  }

  function open() {
    overlay.classList.add('is-open');
    sheet.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    setExpanded(false);
    window.setTimeout(() => sheet.querySelector('[data-create-cancel]')?.focus(), reducedMotion ? 0 : 260);
  }

  function close() {
    overlay.classList.remove('is-open');
    sheet.classList.remove('is-open');
    document.body.style.overflow = '';
    fab.focus();
  }

  fab.addEventListener('click', open);
  overlay.addEventListener('click', close);
  sheet.querySelector('[data-create-cancel]').addEventListener('click', close);
  toggle.addEventListener('click', () => setExpanded(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sheet.classList.contains('is-open')) close();
  });
  sheet.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
    overlay.classList.remove('is-open');
    sheet.classList.remove('is-open');
    document.body.style.overflow = '';
  }));
}

function actionTile(action) {
  return `<a class="id-create-action" href="${action.href}"><span aria-hidden="true">${action.icon}</span><span><strong>${action.label}</strong><small>${action.hint}</small></span></a>`;
}

function boot() {
  if (document.getElementById('idCreateSheet')) return;
  buildSheet();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
