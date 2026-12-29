/**
 * Homepage live tutor rail.
 *
 * Reads the public marketplace and draws one card per registered tutor. Paid
 * and verified tutors lead the list and carry the blue tick; verified tutors
 * who have not paid the £5 fee follow without a tick; everyone else comes last.
 * The tick is the only label — a card never says "badged" or "registered".
 */

import { languageLabel, languageSlug, tutorInitials } from './tutorLabels.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

/**
 * One list, ordered by what a family should see first: paid and verified, then
 * verified, then tutors still sending their documents.
 */
export function orderTutors(payload) {
  const verified = Array.isArray(payload?.verified) ? payload.verified : [];
  const rest = Array.isArray(payload?.tutors) ? payload.tutors : [];
  const badged = verified.filter((tutor) => tutor?.badged === true);
  const verifiedOnly = verified.filter((tutor) => tutor?.badged !== true);
  return [...badged, ...verifiedOnly, ...rest].filter((tutor) => tutor && tutor.id);
}

export function tutorSubtitle(tutor) {
  const language = languageLabel(tutor?.teachingLanguage);
  const focus = String(tutor?.teachingFocus || '').trim();
  if (language && focus) return `${language} · ${focus}`;
  return language || focus || 'Ìdíléwa tutor';
}

export function tutorCardMarkup(tutor) {
  const name = String(tutor?.name || 'Tutor').trim() || 'Tutor';
  const slug = languageSlug(tutor?.teachingLanguage);
  const avatar = typeof tutor?.avatarUrl === 'string' && tutor.avatarUrl
    ? `<img class="tutorAvatar" src="${esc(tutor.avatarUrl)}" alt="" aria-hidden="true" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
    : `<span class="tutorAvatar tutorAvatarInitials" aria-hidden="true">${esc(tutorInitials(name))}</span>`;
  const tick = tutor?.badged === true
    ? '<span class="tutorBadge" role="img" aria-label="Blue tick: documents approved and £5 fee paid">✓</span>'
    : '';
  return `<article class="tutorCard" data-language="${esc(slug)}">
        ${avatar}
        <div class="tutorNameRow"><h3 class="tutorName">${esc(name)}</h3>${tick}</div>
        <p class="tutorLang">${esc(tutorSubtitle(tutor))}</p>
        <a class="tutorChat" href="/tutors#tutor-${encodeURIComponent(String(tutor.id))}">View Profile</a>
      </article>`;
}

export function tutorPillMarkup(tutor) {
  const name = String(tutor?.name || 'Tutor').trim() || 'Tutor';
  const code = (languageSlug(tutor?.teachingLanguage) || '').slice(0, 2).toUpperCase();
  return `<a class="p1-tutor-pill" href="/tutors#tutor-${encodeURIComponent(String(tutor.id))}">${esc(name)}${code ? ` <small>${esc(code)}</small>` : ''}</a>`;
}

const SKELETON_CARD = '<div class="tutorCard tutorCardSkeleton" aria-hidden="true"></div>';

export const TUTOR_CACHE_KEY = 'idilewa:marketplace:tutors:v1';
export const TUTOR_CACHE_MS = 5 * 60 * 1000;

export function readTutorCache(storage = null, now = Date.now()) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    const raw = target?.getItem?.(TUTOR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Number.isFinite(parsed.savedAt) || now - parsed.savedAt > TUTOR_CACHE_MS) return null;
    return parsed.payload || null;
  } catch (_) {
    return null;
  }
}

export function writeTutorCache(payload, storage = null, now = Date.now()) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    target?.setItem?.(TUTOR_CACHE_KEY, JSON.stringify({ savedAt: now, payload }));
  } catch (_) {
    // Private browsing can refuse storage; the live fetch still works.
  }
}

export function matchesLanguage(tutor, filter) {
  if (!filter || filter === 'all') return true;
  return languageSlug(tutor?.teachingLanguage) === languageSlug(filter);
}

function renderInto(grid, tutors) {
  grid.innerHTML = tutors.length
    ? tutors.map(tutorCardMarkup).join('')
    : '<p class="tutorEmpty"><strong>No tutors have joined yet.</strong>New tutors appear here as soon as they create an account.</p>';
}

function paintSidePills(tutors) {
  const row = document.querySelector('[data-live-tutor-pills]');
  if (!row) return;
  row.innerHTML = tutors.slice(0, 4).map(tutorPillMarkup).join('');
  const chip = document.querySelector('[data-live-tutor-languages]');
  if (chip) {
    const languages = new Set(tutors.map((tutor) => languageSlug(tutor?.teachingLanguage)).filter(Boolean));
    chip.textContent = languages.size ? `${languages.size} language${languages.size === 1 ? '' : 's'}` : 'Live';
  }
}

function boot() {
  const section = document.getElementById('tutors');
  const grid = section?.querySelector('.tutorGrid');
  if (!grid) return;
  const filters = [...section.querySelectorAll('.tutorFilters [data-filter]')];
  let tutors = [];
  let activeFilter = 'all';

  const paint = () => renderInto(grid, tutors.filter((tutor) => matchesLanguage(tutor, activeFilter)));

  filters.forEach((button) => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter || 'all';
      filters.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      paint();
    });
  });

  grid.innerHTML = SKELETON_CARD.repeat(4);

  const cached = readTutorCache();
  if (cached) {
    tutors = orderTutors(cached);
    paint();
    paintSidePills(tutors);
  }

  fetch('/api/marketplace/tutors', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) throw new Error(payload?.error || 'The tutor list could not be loaded.');
      return payload;
    })
    .then((payload) => {
      writeTutorCache(payload);
      tutors = orderTutors(payload);
      paint();
      paintSidePills(tutors);
    })
    .catch(() => {
      if (cached) return;
      grid.innerHTML = '<p class="tutorEmpty"><strong>Tutors could not be loaded right now.</strong>Refresh the page, or <a href="/tutors">open the tutor directory</a>.</p>';
    });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
