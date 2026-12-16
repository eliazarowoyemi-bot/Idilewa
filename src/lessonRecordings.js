import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { durationLabel } from './lessonRecorder.js';

const ROOT_ID = 'lesson-recordings-root';
const STYLE_ID = 'id-lesson-recordings-style';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const state = {
  meetingId: '',
  loading: true,
  error: '',
  data: null,
  activePart: new Map(),
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function bytesLabel(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    :root{--id-forest:#1b4332;--id-ink:#0F172A;--id-muted:#475569;--id-canvas:#FAFAF9;--id-card:#FFFFFF;--id-well:#F3F4F6;--id-line:rgba(15,23,42,0.08);--id-ease:cubic-bezier(0.22,1,0.36,1)}
    *{box-sizing:border-box}
    body{margin:0;background:var(--id-canvas);color:var(--id-ink);font-family:system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-text-size-adjust:100%}
    .rec-root{max-width:980px;margin:0 auto;padding:24px 20px calc(32px + env(safe-area-inset-bottom))}
    .rec-top{display:flex;align-items:center;gap:12px;margin-bottom:18px}
    .rec-mark{width:40px;height:40px;border-radius:12px;background:var(--id-forest);color:#fff;display:grid;place-items:center;font-weight:700;font-size:18px}
    .rec-top strong{display:block;font-size:15px;letter-spacing:-0.01em}
    .rec-top small{display:block;color:var(--id-muted);font-size:13px}
    h1{font-size:26px;letter-spacing:-0.02em;margin:0 0 6px}
    .lede{color:var(--id-muted);margin:0 0 20px;line-height:1.5}
    .card{background:var(--id-card);border:1px solid var(--id-line);border-radius:16px;padding:20px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.03);margin-bottom:16px}
    .card h2{margin:0 0 4px;font-size:17px;letter-spacing:-0.01em}
    .card p{margin:0;color:var(--id-muted);font-size:14px;line-height:1.5}
    video{width:100%;border-radius:12px;background:#0b1f18;display:block;margin:14px 0}
    .parts{display:flex;gap:8px;flex-wrap:wrap}
    .part{min-height:44px;padding:0 14px;border-radius:9999px;border:1px solid var(--id-line);background:var(--id-card);color:var(--id-ink);font-size:13.5px;font-weight:650;cursor:pointer;transition:background 150ms var(--id-ease),border-color 150ms var(--id-ease)}
    .part.is-on{background:#ecfdf3;border-color:#a7e0bd;color:#14532d}
    .meta{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px;font-size:13px;color:var(--id-muted)}
    .meta b{color:var(--id-ink);font-weight:650}
    .btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:9999px;border:1px solid var(--id-line);background:var(--id-card);color:var(--id-ink);font-size:14.5px;font-weight:650;text-decoration:none;cursor:pointer}
    .btn.primary{background:var(--id-forest);border-color:var(--id-forest);color:#fff}
    .btn:active{transform:scale(.98)}
    .note{margin-top:14px;font-size:13px;color:var(--id-muted);line-height:1.5}
    .hint{color:var(--id-muted);font-size:14px}
    @media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
  `;
  document.head.appendChild(style);
}

function recordingCard(recording) {
  const parts = Array.isArray(recording.parts) ? recording.parts : [];
  if (!parts.length) return '';
  const activeIndex = state.activePart.get(recording.recordingId) || 0;
  const active = parts[Math.min(activeIndex, parts.length - 1)];
  const names = (Array.isArray(recording.consent) ? recording.consent : [])
    .map((entry) => entry.name)
    .filter(Boolean);
  const consentLine = names.length
    ? `Recorded with everyone's agreement: ${names.join(', ')}.`
    : 'Recorded with everyone\'s agreement.';
  return `<section class="card" data-recording="${escapeHtml(recording.recordingId)}">
    <h2>${escapeHtml(recording.topic || 'Lesson recording')}</h2>
    <p>${escapeHtml(recording.learnerName ? `Lesson with ${recording.learnerName}` : 'Idilewa lesson')}${parts.length > 1 ? ` · ${parts.length} parts` : ''}</p>
    <video controls playsinline preload="metadata" src="${escapeHtml(active?.url || '')}" data-player="${escapeHtml(recording.recordingId)}"></video>
    ${parts.length > 1 ? `<div class="parts">${parts.map((part, position) => `
      <button type="button" class="part ${position === activeIndex ? 'is-on' : ''}" data-part="${position}" data-for="${escapeHtml(recording.recordingId)}">Part ${part.index}</button>`).join('')}
    </div>` : ''}
    <div class="meta">
      <span><b>${escapeHtml(bytesLabel(recording.totalBytes))}</b> stored</span>
      <span>Kept until <b>${escapeHtml(recording.retentionUntil || '')}</b></span>
    </div>
    <p class="note">${escapeHtml(consentLine)} Only the tutor, the learner and their guardian can watch this.</p>
  </section>`;
}

function renderNotice({ title, message, actions = '' }) {
  const node = document.getElementById(ROOT_ID);
  if (!node) return;
  node.innerHTML = `
    <div class="rec-root">
      ${topBar()}
      <div class="card">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(message)}</p>
        ${actions ? `<p class="note">${actions}</p>` : ''}
      </div>
    </div>`;
}

function topBar() {
  return `<div class="rec-top">
    <div class="rec-mark" aria-hidden="true">Ì</div>
    <div><strong>Lesson recordings</strong><small>Private to this lesson</small></div>
  </div>`;
}

function render() {
  const node = document.getElementById(ROOT_ID);
  if (!node) return;
  if (state.loading) {
    node.innerHTML = `<div class="rec-root">${topBar()}<div class="card"><p class="hint">Opening the lesson recordings…</p></div></div>`;
    return;
  }
  const recordings = state.data?.recordings || [];
  node.innerHTML = `
    <div class="rec-root">
      ${topBar()}
      <h1>${escapeHtml(state.data?.topic || 'Lesson recordings')}</h1>
      <p class="lede">${recordings.length
        ? 'Recordings are kept privately for 30 days, then removed. Everyone in the lesson agreed before recording started.'
        : 'Recordings appear here after a lesson that everyone agreed to record.'}</p>
      ${recordings.length
        ? recordings.map(recordingCard).join('')
        : '<div class="card"><p class="hint">No recordings for this lesson yet.</p></div>'}
      <p class="note"><a class="btn" href="/lesson-room?room=${encodeURIComponent(state.meetingId)}">Back to the lesson room</a></p>
    </div>`;
  bindPlayers();
}

function bindPlayers() {
  for (const button of document.querySelectorAll('.part')) {
    button.addEventListener('click', () => {
      const recordingId = button.dataset.for;
      const position = Number(button.dataset.part) || 0;
      state.activePart.set(recordingId, position);
      const card = button.closest('[data-recording]');
      const recording = (state.data?.recordings || []).find((item) => item.recordingId === recordingId);
      const part = recording?.parts?.[position];
      const player = card?.querySelector('video');
      if (player && part) {
        player.src = part.url;
        void player.play().catch(() => {});
      }
      card?.querySelectorAll('.part').forEach((node, index) => node.classList.toggle('is-on', index === position));
    });
  }
  for (const player of document.querySelectorAll('video[data-player]')) {
    player.addEventListener('ended', () => {
      const recordingId = player.dataset.player;
      const recording = (state.data?.recordings || []).find((item) => item.recordingId === recordingId);
      const position = state.activePart.get(recordingId) || 0;
      const next = recording?.parts?.[position + 1];
      if (!next) return;
      state.activePart.set(recordingId, position + 1);
      player.src = next.url;
      void player.play().catch(() => {});
      player.closest('[data-recording]')?.querySelectorAll('.part')
        .forEach((node, index) => node.classList.toggle('is-on', index === position + 1));
    });
  }
}

async function sessionToken() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch (_) {
    return '';
  }
}

function readMeetingId(search) {
  const params = new URLSearchParams(String(search || ''));
  const raw = String(params.get('meeting') || params.get('room') || '').trim();
  return UUID_PATTERN.test(raw) ? raw.toLowerCase() : '';
}

async function boot() {
  injectStyle();
  state.meetingId = readMeetingId(window.location.search);
  if (!state.meetingId) {
    state.loading = false;
    renderNotice({
      title: 'Open this page from a lesson',
      message: 'This page shows the recordings of one lesson. Open it from your lesson room or the link your tutor shared.',
      actions: '<a class="btn primary" href="/">Back to Idilewa</a>',
    });
    return;
  }

  const token = await sessionToken();
  if (!token) {
    state.loading = false;
    renderNotice({
      title: 'Sign in to watch this lesson',
      message: 'Recordings are private to the tutor, the learner and their guardian. Sign in with the account that took part in the lesson.',
      actions: '<a class="btn primary" href="/tutor-login">Tutor sign in</a> <a class="btn" href="/learner-login">Learner sign in</a>',
    });
    return;
  }

  render();
  try {
    const response = await fetch(`/api/lesson-recordings?meeting=${encodeURIComponent(state.meetingId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) {
      throw new Error(payload?.error || 'The recordings for this lesson could not be opened.');
    }
    state.data = payload;
    state.loading = false;
    render();
  } catch (error) {
    state.loading = false;
    renderNotice({
      title: 'These recordings could not be opened',
      message: error instanceof Error ? error.message : 'Please try again in a moment.',
      actions: '<button type="button" class="btn primary" onclick="window.location.reload()">Try again</button>',
    });
  }
}

void boot();
