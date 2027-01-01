import { isSupabaseConfigured, supabase } from './supabaseClient.js';

/**
 * The safeguarding desk. It is an ordinary idilewa.com page, and the server
 * decides who belongs here: a signed-in account that also has an active row in
 * admin_users. Nothing about that decision is made in this file.
 */
const RANGES = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

const state = {
  days: 7,
  loading: true,
  error: '',
  denied: false,
  over: false,
  overview: null,
  viewer: null,
  status: '',
  busy: '',
};

const root = () => document.getElementById('safeguarding-root');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function whenLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'No time set';
  return date.toLocaleString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

const STATE_COPY = {
  live: 'Live now',
  waiting: 'Waiting to start',
  scheduled: 'Scheduled',
  ended: 'Ended',
  unknown: 'Unknown',
};

async function sessionToken() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch (_) {
    return '';
  }
}

function setStatus(message) {
  state.status = message;
  const line = document.querySelector('[data-sg-status]');
  if (line) line.textContent = message;
}

function brandBar(viewer) {
  return `
    <header class="sg-bar">
      <a class="sg-brand" href="/" aria-label="Ìdíléwa home">
        <span class="sg-brand__mark"><img src="/assets/idilewa-mark.png" alt="" width="30" height="30"></span>
        <span class="sg-brand__word">Ìdíléwa</span>
      </a>
      <div class="sg-bar__right">
        <span class="sg-bar__desk">Safeguarding desk</span>
        ${viewer ? `<span class="sg-chip">Signed in as ${`${escapeHtml(viewer.displayName || viewer.email || 'Admin')} · ${escapeHtml(viewer.role.replace(/_/g, ' '))}`}</span>` : ''}
        <a class="sg-bar__exit" href="/">Leave this page</a>
      </div>
    </header>`;
}

function gate() {
  return `${brandBar(null)}
    <main class="sg-main">
      <section class="sg-card sg-card--narrow">
        <h1>Sign in to open the safeguarding desk</h1>
        <p>This desk shows live children's lessons, so it opens only for a signed-in member of the safeguarding team.</p>
        <div class="sg-actions">
          <a class="sg-btn sg-btn--primary" href="/login">Sign in</a>
          <a class="sg-btn sg-btn--ghost" href="/">Back to Ìdíléwa</a>
        </div>
      </section>
    </main>`;
}

function denied() {
  return `${brandBar(null)}
    <main class="sg-main">
      <section class="sg-card sg-card--narrow">
        <h1>This page belongs to the safeguarding team</h1>
        <p>Your account is signed in, but it is not on the safeguarding list. Ask a Super Admin to add you with the safeguarding, operations or auditor role.</p>
        <div class="sg-actions">
          <a class="sg-btn sg-btn--ghost" href="/">Back to Ìdíléwa</a>
        </div>
      </section>
    </main>`;
}

function rangeBar() {
  return `
    <div class="sg-ranges" role="group" aria-label="Choose a time range">
      ${RANGES.map(({ days, label }) => `
        <button type="button" class="sg-range${days === state.days ? ' is-on' : ''}" data-sg-range="${days}" aria-pressed="${days === state.days}">${escapeHtml(label)}</button>
      `).join('')}
    </div>`;
}

function readinessRow(label, ready, fix, state = '') {
  return `
    <li class="sg-ready${ready ? ' is-ok' : ' is-missing'}">
      <span class="sg-ready__label">${escapeHtml(label)}</span>
      <span class="sg-ready__state">${escapeHtml(state || (ready ? 'Ready' : 'Missing'))}</span>
      ${ready && !state ? '' : `<span class="sg-ready__fix">${escapeHtml(fix)}</span>`}
    </li>`;
}

/** What this deployment can actually do, so silence is never the only signal. */
function readiness(overview) {
  return `
    <ul class="sg-readiness" aria-label="Zoom readiness">
      ${overview.sdkKeyReusesServerClientId
        ? readinessRow('Lesson room', false, 'ZOOM_MEETING_SDK_KEY holds the OAuth client id. Zoom needs a Meeting SDK app, which has its own key and secret; copy those instead.', 'Wrong key')
        : readinessRow('Lesson room', overview.meetingRoomConfigured, 'Add ZOOM_MEETING_SDK_KEY and ZOOM_MEETING_SDK_SECRET to this deployment. They come from a Meeting SDK app, not the OAuth client, then redeploy.')}
      ${readinessRow('Watch links', overview.observersConfigured, 'Add ZOOM_OBSERVER_SECRET to this deployment, then redeploy. The family link still works.')}
    </ul>`;
}

function stats(overview) {
  const notice = readiness(overview);
  return `
    <div class="sg-stats">
      <div class="sg-stat"><span class="sg-stat__value">${overview.live.length}</span><span class="sg-stat__label">Live or waiting now</span></div>
      <div class="sg-stat"><span class="sg-stat__value">${overview.upcoming.length}</span><span class="sg-stat__label">Starting soon</span></div>
      <div class="sg-stat"><span class="sg-stat__value">${overview.recordings.length}</span><span class="sg-stat__label">Recording notices</span></div>
    </div>
    ${notice}`;
}

function lessonRow(lesson) {
  const notified = lesson.adminNotifiedAt
    ? 'The team was emailed when this lesson was made.'
    : 'No safeguarding email is on record for this lesson.';
  const busy = state.busy === lesson.id;
  return `
    <article class="sg-lesson" data-sg-lesson="${escapeHtml(lesson.id)}">
      <div class="sg-lesson__head">
        <h3 class="sg-lesson__topic">${escapeHtml(lesson.topic)}</h3>
        <span class="sg-state sg-state--${escapeHtml(lesson.state)}">${escapeHtml(STATE_COPY[lesson.state] || lesson.state)}</span>
      </div>
      <dl class="sg-lesson__facts">
        <div><dt>Learner</dt><dd>${escapeHtml(lesson.learnerName)}</dd></div>
        <div><dt>Tutor</dt><dd>${escapeHtml(lesson.tutor?.name || 'Not recorded')}</dd></div>
        <div><dt>Scheduled</dt><dd>${escapeHtml(whenLabel(lesson.startAt))}${lesson.durationMinutes ? ` · ${escapeHtml(lesson.durationMinutes)} minutes` : ''}</dd></div>
      </dl>
      <p class="sg-lesson__note">${escapeHtml(notified)}</p>
      <div class="sg-lesson__actions">
        <button type="button" class="sg-btn sg-btn--primary" data-sg-watch="${escapeHtml(lesson.id)}"${lesson.watchable && !busy ? '' : ' disabled'}>
          ${busy ? 'Opening…' : 'Watch this lesson'}
        </button>
        <button type="button" class="sg-btn sg-btn--ghost" data-sg-family="${escapeHtml(lesson.familyUrl)}">Copy family link</button>
      </div>
    </article>`;
}

function lessonsPanel(overview) {
  const lessons = [...overview.live, ...overview.upcoming];
  const body = lessons.length
    ? `<div class="sg-lessons">${lessons.map(lessonRow).join('')}</div>`
    : `<p class="sg-empty">No lesson is running or about to start. Lessons appear here as soon as a tutor creates one.</p>`;
  return `
    <section class="sg-panel" aria-labelledby="sgLessons">
      <div class="sg-panel__head">
        <h2 id="sgLessons">Lessons to watch</h2>
        <p>Watching joins the room with your camera off and your microphone muted. The tutor and child see you arrive.</p>
      </div>
      ${body}
    </section>`;
}

function recordingsPanel(overview) {
  const body = overview.recordings.length
    ? `<ul class="sg-recordings">${overview.recordings.map((notice) => `
        <li class="sg-recording">
          <div>
            <strong>${escapeHtml(notice.topic)}</strong>
            <span class="sg-recording__meta">${escapeHtml(notice.learnerName)} · ${escapeHtml(notice.event.replace(/^recording\./, '').replace(/_/g, ' '))} · ${escapeHtml(whenLabel(notice.createdAt))}${notice.durationMinutes ? ` · ${escapeHtml(notice.durationMinutes)} minutes` : ''}</span>
          </div>
          ${notice.shareUrl || notice.playUrl
            ? `<a class="sg-btn sg-btn--ghost" href="${escapeHtml(notice.shareUrl || notice.playUrl)}" target="_blank" rel="noopener noreferrer">Open the recording</a>`
            : '<span class="sg-recording__meta">No cloud link yet</span>'}
        </li>`).join('')}</ul>`
    : `<p class="sg-empty">No recording notice yet. Zoom writes one when a lesson records, and again when the recording is ready.</p>`;
  return `
    <section class="sg-panel" aria-labelledby="sgRecordings">
      <div class="sg-panel__head">
        <h2 id="sgRecordings">Recording notices</h2>
        <p>Every lesson records itself in the cloud. This is the paper trail Zoom leaves behind.</p>
      </div>
      ${body}
    </section>`;
}

function dashboard() {
  return `${brandBar(state.viewer)}
    <main class="sg-main">
      <div class="sg-intro">
        <div>
          <h1>Safeguarding</h1>
          <p>Live lessons, the family's own link and the recording trail, in one place.</p>
        </div>
        ${rangeBar()}
      </div>
      <p class="sg-status" role="status" aria-live="polite" data-sg-status>${escapeHtml(state.status)}</p>
      ${state.overview ? stats(state.overview) + lessonsPanel(state.overview) + recordingsPanel(state.overview) : ''}
      <p class="sg-foot">Every visit here is written to the audit log.</p>
    </main>`;
}

function failure() {
  return `${brandBar(state.viewer)}
    <main class="sg-main">
      <section class="sg-card sg-card--narrow">
        <h1>The desk could not be opened</h1>
        <p>${escapeHtml(state.error || 'Please try again in a moment.')}</p>
        <div class="sg-actions">
          <button type="button" class="sg-btn sg-btn--primary" data-sg-retry>Try again</button>
          <a class="sg-btn sg-btn--ghost" href="/">Back to Ìdíléwa</a>
        </div>
      </section>
    </main>`;
}

function loadingView() {
  return `${brandBar(state.viewer)}
    <main class="sg-main">
      <div class="sg-intro"><div><h1>Safeguarding</h1><p>Opening the desk…</p></div></div>
      <div class="sg-skeleton" aria-hidden="true"></div>
      <div class="sg-skeleton" aria-hidden="true"></div>
    </main>`;
}

function render() {
  const host = root();
  if (!host) return;
  if (state.over) {
    host.innerHTML = gate();
    return;
  }
  if (state.denied) {
    host.innerHTML = denied();
    return;
  }
  if (state.loading) {
    host.innerHTML = loadingView();
    return;
  }
  if (state.error) {
    host.innerHTML = failure();
    return;
  }
  host.innerHTML = dashboard();
}

async function load(days = state.days) {
  state.days = days;
  state.loading = !state.overview;
  state.error = '';
  state.denied = false;
  render();

  const token = await sessionToken();
  if (!token) {
    state.over = true;
    state.loading = false;
    render();
    return;
  }

  try {
    const response = await fetch(`/api/monitor?days=${encodeURIComponent(days)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 401) {
      state.over = true;
      state.loading = false;
      render();
      return;
    }
    if (response.status === 403) {
      state.denied = true;
      state.loading = false;
      render();
      return;
    }
    if (!response.ok || !payload) throw new Error(payload?.error || 'The safeguarding desk could not be opened.');
    state.overview = payload;
    state.viewer = payload.viewer || state.viewer;
    state.loading = false;
    render();
  } catch (error) {
    state.loading = false;
    state.error = error instanceof Error ? error.message : 'The safeguarding desk could not be opened.';
    render();
  }
}

async function watch(lessonId) {
  const token = await sessionToken();
  if (!token) {
    state.over = true;
    render();
    return;
  }
  state.busy = lessonId;
  render();
  try {
    const response = await fetch('/api/monitor', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ meetingId: lessonId }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.url) throw new Error(payload?.error || 'The lesson could not be opened.');
    state.busy = '';
    render();
    setStatus(`Opening ${payload.topic || 'the lesson'}. Your camera stays off.`);
    const opened = window.open(payload.url, '_blank', 'noopener');
    if (!opened) setStatus(`Your browser blocked the new tab. Open the lesson here: ${payload.url}`);
  } catch (error) {
    state.busy = '';
    render();
    setStatus(error instanceof Error ? error.message : 'The lesson could not be opened.');
  }
}

async function copyFamilyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    setStatus('Copied the family link. Send it to the guardian if they lost the email.');
  } catch (_) {
    setStatus(`Copy this link yourself: ${url}`);
  }
}

function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const range = target.closest('[data-sg-range]');
  if (range) {
    void load(Number(range.dataset.sgRange));
    return;
  }
  if (target.closest('[data-sg-retry]')) {
    void load();
    return;
  }
  const watchButton = target.closest('[data-sg-watch]');
  if (watchButton) {
    void watch(watchButton.dataset.sgWatch);
    return;
  }
  const familyButton = target.closest('[data-sg-family]');
  if (familyButton) {
    void copyFamilyLink(familyButton.dataset.sgFamily);
  }
}

function boot() {
  document.addEventListener('click', onClick);
  render();
  void load(state.days);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}

export { load, watch, copyFamilyLink, render, sessionToken };
