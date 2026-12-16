const STYLE_ID = 'id-lesson-room-style';

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .lesson-room-root{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;background:#FAFAF9;color:#0F172A;font-family:"Inter","Segoe UI",system-ui,-apple-system,sans-serif;line-height:1.5;-webkit-tap-highlight-color:transparent}
    .lesson-room-card{width:100%;max-width:520px;background:#FFFFFF;border:1px solid rgba(15,23,42,0.08);border-radius:20px;box-shadow:0 1px 2px rgba(0,0,0,0.04),0 4px 12px rgba(0,0,0,0.03);padding:24px;box-sizing:border-box}
    .lesson-room-brand{display:flex;align-items:center;gap:10px;margin-bottom:20px}
    .lesson-room-mark{width:36px;height:36px;border-radius:9999px;background:#1b4332;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px}
    .lesson-room-brand strong{font-size:17px;letter-spacing:-0.02em}
    .lesson-room-status{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:9999px;background:#F3F4F6;color:#475569;font-size:13px;font-weight:600;margin-bottom:14px}
    .lesson-room-status-dot{width:8px;height:8px;border-radius:9999px;background:#b08968}
    .lesson-room-status.is-live{background:#ecfdf5;color:#1b4332}
    .lesson-room-status.is-live .lesson-room-status-dot{background:#1b4332;animation:lessonRoomPulse 1.6s cubic-bezier(0.22,1,0.36,1) infinite}
    .lesson-room-status.is-ended{background:#F3F4F6;color:#475569}
    @keyframes lessonRoomPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.8)}}
    .lesson-room-title{margin:0 0 6px;font-size:24px;letter-spacing:-0.02em;line-height:1.25}
    .lesson-room-sub{margin:0 0 18px;color:#475569;font-size:15px}
    .lesson-room-details{display:grid;gap:10px;margin:0 0 20px;padding:16px;background:#F3F4F6;border-radius:14px}
    .lesson-room-details div{display:flex;flex-direction:column;gap:2px}
    .lesson-room-details dt{font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#475569;font-weight:600}
    .lesson-room-details dd{margin:0;font-size:15px;color:#0F172A;word-break:break-word}
    .lesson-room-join{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border-radius:12px;background:#1b4332;color:#FFFFFF;font-size:16px;font-weight:600;text-decoration:none;border:none;cursor:pointer;transition:transform 150ms cubic-bezier(0.2,0,0,1),opacity 150ms cubic-bezier(0.22,1,0.36,1)}
    .lesson-room-join:active{transform:scale(0.98)}
    .lesson-room-join:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:2px}
    .lesson-room-join[aria-disabled="true"]{opacity:.55;pointer-events:none}
    .lesson-room-note{margin:14px 0 0;font-size:13px;color:#475569;text-align:center}
    .lesson-room-error{margin:0 0 12px;font-size:15px;color:#0F172A}
    .lesson-room-home{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:48px;border-radius:12px;border:1px solid rgba(15,23,42,0.08);background:#FFFFFF;color:#0F172A;font-size:15px;font-weight:600;text-decoration:none}
    .lesson-room-loading{color:#475569;font-size:15px;text-align:center}
    @media (prefers-reduced-motion: reduce){.lesson-room-status.is-live .lesson-room-status-dot{animation:none}.lesson-room-join{transition:none}}
  `;
  document.head.appendChild(style);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWhen(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function statusInfo(room) {
  if (room.endedAt) return { text: 'Lesson ended', className: 'is-ended' };
  if (room.startedAt) return { text: 'Lesson in progress', className: 'is-live' };
  return { text: 'Waiting for others to join', className: '' };
}

function renderRoom(room) {
  const status = statusInfo(room);
  const ended = Boolean(room.endedAt);
  return `<section class="lesson-room-card" aria-live="polite">
    <div class="lesson-room-brand"><span class="lesson-room-mark" aria-hidden="true">Ì</span><strong>Ìdíléwa</strong></div>
    <span class="lesson-room-status ${status.className}"><span class="lesson-room-status-dot" aria-hidden="true"></span>${escapeHtml(status.text)}</span>
    <h1 class="lesson-room-title">${escapeHtml(room.topic || 'Idilewa lesson')}</h1>
    <p class="lesson-room-sub">${room.learnerName ? `${escapeHtml(room.learnerName)} · ` : ''}${escapeHtml(formatWhen(room.startAt))} · ${Number(room.durationMinutes) || 30} minutes</p>
    <dl class="lesson-room-details">
      ${room.details ? `<div><dt>What will be taught</dt><dd>${escapeHtml(room.details)}</dd></div>` : ''}
      ${room.password ? `<div><dt>Passcode</dt><dd>${escapeHtml(room.password)}</dd></div>` : ''}
    </dl>
    ${room.joinUrl && !ended
      ? `<a class="lesson-room-join" href="${escapeHtml(room.joinUrl)}" target="_blank" rel="noopener">${room.startedAt ? 'Join Zoom lesson now' : 'Open Zoom lesson'} <span aria-hidden="true">→</span></a>`
      : ''}
    <p class="lesson-room-note">${ended ? 'This lesson has ended. Thank you for learning with Idilewa.' : room.startedAt ? 'Your tutor is in the room. Join now.' : 'Keep this page open. The room opens Zoom. The lesson starts when your tutor joins.'}</p>
  </section>`;
}

function renderError(message) {
  return `<section class="lesson-room-card">
    <div class="lesson-room-brand"><span class="lesson-room-mark" aria-hidden="true">Ì</span><strong>Ìdíléwa</strong></div>
    <p class="lesson-room-error">${escapeHtml(message)}</p>
    <a class="lesson-room-home" href="https://idilewa.com/">Go to Idilewa</a>
  </section>`;
}

async function loadRoom(root, roomId, isRefresh = false) {
  if (!isRefresh) root.innerHTML = '<p class="lesson-room-loading">Opening your lesson room…</p>';
  try {
    const response = await fetch(`/api/dashboard/lesson-room?room=${encodeURIComponent(roomId)}`, {
      headers: { Accept: 'application/json' },
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.room) {
      root.innerHTML = renderError(typeof result?.error === 'string' ? result.error : 'This lesson room could not be loaded.');
      return null;
    }
    root.innerHTML = renderRoom(result.room);
    return result.room;
  } catch (error) {
    if (!isRefresh) root.innerHTML = renderError('This lesson room could not be loaded. Check your internet connection and try again.');
    return null;
  }
}

function start() {
  const root = document.getElementById('lesson-room-root');
  if (!root) return;
  injectStyle();
  const params = new URLSearchParams(window.location.search);
  const roomId = (params.get('room') || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
    root.innerHTML = renderError('This lesson room link is not valid. Open the link from your email again.');
    return;
  }
  void loadRoom(root, roomId).then((room) => {
    if (!room || room.endedAt) return;
    const timer = window.setInterval(async () => {
      const next = await loadRoom(root, roomId, true);
      if (next?.endedAt) window.clearInterval(timer);
    }, 20_000);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
