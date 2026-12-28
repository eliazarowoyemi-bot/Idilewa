/**
 * Tutor verification page controller.
 *
 * The page is linked from the tutor account menu, so it has to work for a
 * signed-in tutor and explain itself to anyone else. Every decision that
 * matters (badge, permission, review) is made by the API, never here.
 */
import { supabase, getSessionAccessToken } from './supabaseClient.js';

const COUNTRIES = [
  'England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland',
  'Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Uganda', 'Tanzania', 'Zimbabwe',
  'United States', 'Canada', 'France', 'Germany', 'Netherlands', 'Belgium',
  'Spain', 'Portugal', 'Italy', 'Sweden', 'Norway', 'Denmark', 'Finland',
  'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'India', 'Pakistan',
  'Jamaica', 'Trinidad and Tobago', 'Barbados', 'Brazil', 'Australia', 'New Zealand',
  'Other country',
];

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ACCEPTED = '.pdf,.jpg,.jpeg,.png,.webp';

const STATUS_COPY = {
  draft: { label: 'Not submitted yet', tone: 'is-waiting' },
  submitted: { label: 'Waiting for review', tone: 'is-waiting' },
  in_review: { label: 'Review in progress', tone: 'is-waiting' },
  changes_requested: { label: 'Changes requested', tone: 'is-closed' },
  approved: { label: 'Approved', tone: '' },
  rejected: { label: 'Not approved', tone: 'is-closed' },
  suspended: { label: 'Suspended', tone: 'is-closed' },
};

const state = {
  token: '',
  verification: null,
  requirements: [],
  config: null,
  pending: new Map(),
  uploading: '',
  submitting: false,
};

const el = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function showNote(node, message, tone = 'error') {
  if (!node) return;
  node.className = `note ${tone}`;
  node.textContent = message;
  node.classList.remove('hidden');
}

function hideNote(node) {
  if (!node) return;
  node.classList.add('hidden');
  node.textContent = '';
}

async function api(path, { method = 'GET', body = null, headers = {} } = {}) {
  const response = await fetch(path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error || 'The request could not be completed.');
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function renderCountryOptions() {
  const select = el('country');
  if (!select || select.options.length) return;
  select.replaceChildren(...COUNTRIES.map((country) => {
    const option = document.createElement('option');
    option.value = country;
    option.textContent = country;
    return option;
  }));
}

function statusPill() {
  const verification = state.verification;
  if (!verification) return '';
  const copy = STATUS_COPY[verification.status] || STATUS_COPY.draft;
  if (verification.verified) return '<span class="status-pill">Documents approved · blue tick live</span>';
  return `<span class="status-pill ${copy.tone}">${esc(copy.label)}</span>`;
}

function renderStatus() {
  const row = el('status-row');
  if (!row) return;
  if (!state.verification) {
    row.innerHTML = '<span class="status-pill is-waiting">Sign in to see your status</span>';
    return;
  }
  const parts = [statusPill()];
  if (state.verification.fee?.paid) parts.push('<span class="status-pill">£5 fee paid</span>');
  else parts.push('<span class="status-pill is-waiting">£5 fee due</span>');
  const onFile = (state.verification.documents || []).filter((document) => document.uploaded).length;
  parts.push(`<span class="status-pill ${onFile === state.requirements.length ? '' : 'is-waiting'}">${onFile}/${state.requirements.length} documents on file</span>`);
  row.innerHTML = parts.join('');
}

function pipelineSteps(verification) {
  const status = verification?.status || 'draft';
  const checksDone = state.requirements.length > 0
    && state.requirements.every((document) => verification?.checks?.[document.id]?.status === 'approved');
  const reviewed = ['approved', 'rejected', 'suspended'].includes(status) && checksDone;
  const permission = Boolean(verification?.permission?.child || verification?.permission?.adult);
  return [
    { label: 'Register', detail: 'Your tutor account is active.', done: true },
    { label: 'Verify application', detail: 'Country, permission and documents sent.', done: status !== 'draft' },
    { label: 'Admin review', detail: 'A reviewer checks every document.', done: reviewed },
    { label: 'Teaching permission', detail: 'Child or adult teaching approved.', done: permission },
    { label: 'Badge displayed', detail: 'The blue tick shows on your marketplace profile once the £5 fee is paid.', done: Boolean(verification?.badged) },
    { label: 'Parent approval', detail: 'A family approves the connection first.', after: true },
    { label: 'Lesson booking', detail: 'Bookings open after that approval.', after: true },
    { label: 'Classroom access', detail: 'The live classroom opens for confirmed lessons.', after: true },
  ];
}

function renderPipeline() {
  const list = el('pipeline');
  if (!list) return;
  const steps = pipelineSteps(state.verification);
  const currentIndex = steps.findIndex((step) => !step.done && !step.after);
  list.innerHTML = steps.map((step, index) => {
    const done = step.done === true;
    const current = index === currentIndex;
    const marker = done ? '✓' : step.after ? '→' : String(index + 1);
    const label = step.after ? `${step.label} · after the badge` : step.label;
    return `<li class="step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}">
      <span class="dot" aria-hidden="true">${marker}</span>
      <b>${esc(label)}</b>
      <small>${esc(step.detail)}</small>
    </li>`;
  }).join('');
}

function renderRequirements() {
  const host = el('requirements');
  if (!host) return;
  const verification = state.verification;
  const items = state.requirements.map((document) => {
    const saved = (verification?.documents || []).find((row) => row.id === document.id);
    const approved = verification?.checks?.[document.id]?.status === 'approved';
    const done = Boolean(saved?.uploaded);
    return `<div class="requirement ${done ? 'is-done' : ''}">
      <span class="tick" aria-hidden="true">${done ? '✓' : ''}</span>
      <div>
        <strong>${esc(document.label)}</strong>
        <small>${esc(document.hint)}</small>
        ${approved ? '<small class="muted">Reviewed and approved.</small>' : ''}
      </div>
    </div>`;
  }).join('');
  host.innerHTML = items + `<div class="requirement">
      <span class="tick" aria-hidden="true">£</span>
      <div>
        <strong>£5 verification fee</strong>
        <small>One payment covers the review. Stripe handles the card details.</small>
      </div>
    </div>`;
}

function renderDocumentSlots() {
  const host = el('document-slots');
  if (!host) return;
  const verification = state.verification;
  host.innerHTML = state.requirements.map((document) => {
    const saved = (verification?.documents || []).find((row) => row.id === document.id);
    const pending = state.pending.get(document.id);
    const fileName = pending?.fileName || saved?.fileName || '';
    const statusText = pending
      ? `Ready to send · ${esc(fileName)}`
      : saved?.uploaded
        ? `On file · ${esc(fileName || 'uploaded')}`
        : 'Not uploaded yet';
    const busy = state.uploading === document.id;
    return `<div class="requirement ${saved?.uploaded || pending ? 'is-done' : ''}">
      <span class="tick" aria-hidden="true">${saved?.uploaded || pending ? '✓' : ''}</span>
      <div style="flex:1 1 220px">
        <strong>${esc(document.label)}</strong>
        <small class="file">${statusText}</small>
        <div class="upload-row" style="margin-top:8px">
          <input type="file" accept="${ACCEPTED}" data-upload="${esc(document.id)}" aria-label="Upload ${esc(document.label)}" />
          <span class="file">${busy ? 'Uploading…' : 'PDF, JPG, PNG or WEBP · up to 4 MB'}</span>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderFee() {
  const verification = state.verification;
  const paid = Boolean(verification?.fee?.paid);
  const amount = verification?.fee?.amountMinorUnits ?? 500;
  const currency = verification?.fee?.currency || 'GBP';
  el('fee-amount').textContent = `${currency === 'GBP' ? '£' : `${currency} `}${(amount / 100).toFixed(2)}`;
  el('fee-status').textContent = paid
    ? `Paid on ${new Date(verification.fee.paidAt).toLocaleDateString()}`
    : 'Not paid yet';
  const button = el('pay-fee');
  button.disabled = paid || !state.token || state.config?.stripeConfigured === false;
  button.textContent = paid ? 'Fee paid' : 'Pay £5 securely';
  const note = el('fee-note');
  if (state.config && state.config.stripeConfigured === false) {
    showNote(note, 'Card payment is not configured on this deployment yet. Contact the Ìdíléwa team.', 'warn');
  } else if (paid) {
    hideNote(note);
  }
}

function render() {
  renderStatus();
  renderPipeline();
  renderRequirements();
  renderDocumentSlots();
  renderFee();
  const submit = el('submit-application');
  if (submit) submit.disabled = !state.token || state.submitting || state.uploading !== '';
  const intro = el('application-intro');
  if (intro && state.verification) {
    intro.textContent = state.verification.verified
      ? 'Your badge is live. Add a new document only when something changes, such as a renewal.'
      : 'Choose the country you teach from, the learners you want to teach, then attach each document. You can add documents in more than one visit.';
  }
}

function renderSignedOut() {
  el('application-card').innerHTML = `<h2>Sign in as a tutor</h2>
    <p>This page is for tutors. Sign in to start or track your verification.</p>
    <div class="actions">
      <a class="tv-btn tv-primary" href="/tutor-login">Tutor Sign In</a>
      <a class="tv-btn tv-ghost" href="/tutor-signup">Create a tutor account</a>
      <a class="tv-btn tv-ghost" href="/tutors">Browse tutors</a>
    </div>`;
  el('status-row').innerHTML = '<span class="status-pill is-waiting">Sign in to see your status</span>';
  for (const id of ['pay-fee', 'submit-application']) {
    const control = el(id);
    if (control) control.disabled = true;
  }
}

function renderNotTutor() {
  el('application-card').innerHTML = `<h2>This page is for tutors</h2>
    <p>The account you are signed in with is not a tutor account. If you teach on Ìdíléwa, sign in with your tutor account.</p>
    <div class="actions"><a class="tv-btn tv-primary" href="/tutor-login">Switch account</a><a class="tv-btn tv-ghost" href="/tutors">Browse tutors</a></div>`;
}

async function loadStatus() {
  const payload = await api('/api/verification/status');
  state.verification = payload.verification;
  state.requirements = payload.requirements || [];
  render();
}

async function loadConfig() {
  try {
    state.config = await api('/api/verification/config');
  } catch {
    state.config = null;
  }
  const documents = state.config?.documents || state.config?.requirements || [];
  if (documents.length) state.requirements = documents;
  render();
}

async function uploadDocument(documentId, file) {
  if (!file) return;
  if (file.size > MAX_UPLOAD_BYTES) {
    showNote(el('application-error'), 'That file is larger than 4 MB. Compress it or upload a smaller scan.');
    return;
  }
  state.uploading = documentId;
  hideNote(el('application-error'));
  render();
  try {
    const signed = await api('/api/verification/upload-url', {
      method: 'POST',
      body: { documentId, fileName: file.name },
    });
    const { error } = await supabase.storage
      .from('tutor-verification')
      .uploadToSignedUrl(signed.path, signed.token, file, {
        contentType: file.type || 'application/octet-stream',
      });
    if (error) throw new Error('The file could not be uploaded. Try again.');
    state.pending.set(documentId, { id: documentId, path: signed.path, fileName: file.name });
    showNote(el('application-error'), `${file.name} is ready. Send the application to attach it.`, 'ok');
  } catch (error) {
    showNote(el('application-error'), error.message);
  } finally {
    state.uploading = '';
    render();
  }
}

async function submitApplication(event) {
  event.preventDefault();
  hideNote(el('application-error'));
  hideNote(el('application-success'));
  const country = el('country').value;
  const scope = document.querySelector('input[name="scope"]:checked')?.value || '';
  if (!country) return showNote(el('application-error'), 'Choose the country you teach from.');
  if (!scope) return showNote(el('application-error'), 'Choose children, adults or both.');

  const documents = [...state.pending.values()];
  const alreadyOnFile = (state.verification?.documents || []).some((document) => document.uploaded);
  if (!documents.length && !alreadyOnFile) {
    return showNote(el('application-error'), 'Attach at least one document before sending the application.');
  }

  state.submitting = true;
  render();
  try {
    const payload = await api('/api/verification/submit', {
      method: 'POST',
      body: { country, scope, documents },
    });
    state.verification = payload.verification;
    state.requirements = payload.requirements || state.requirements;
    state.pending.clear();
    showNote(el('application-success'), 'Application sent. A reviewer will check your documents and update the status here.', 'ok');
  } catch (error) {
    showNote(el('application-error'), error.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function payFee() {
  hideNote(el('fee-note'));
  const button = el('pay-fee');
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Opening checkout…';
  try {
    const payload = await api('/api/verification/fee', { method: 'POST', body: {} });
    if (!payload?.url) throw new Error('Stripe did not return a checkout page.');
    window.location.href = payload.url;
  } catch (error) {
    showNote(el('fee-note'), error.message, 'error');
    button.disabled = false;
    button.textContent = original;
  }
}

async function confirmFeeIfReturning() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('fee') !== 'success') return;
  const sessionId = params.get('session_id') || '';
  if (!sessionId) return;
  try {
    const payload = await api('/api/verification/fee-confirm', { method: 'POST', body: { sessionId } });
    state.verification = payload.verification;
    showNote(el('fee-note'), 'Payment confirmed. Your £5 verification fee is recorded.', 'ok');
    window.history.replaceState({}, '', '/tutor-verification');
  } catch (error) {
    showNote(el('fee-note'), error.message, 'error');
  }
  render();
}

function bind() {
  el('application-form').addEventListener('submit', submitApplication);
  el('pay-fee').addEventListener('click', payFee);
  el('refresh-status').addEventListener('click', () => loadStatus().catch((error) => showNote(el('application-error'), error.message)));

  document.addEventListener('change', (event) => {
    const input = event.target.closest('[data-upload]');
    if (!input) return;
    uploadDocument(input.dataset.upload, input.files?.[0]);
  });
}

async function start() {
  renderCountryOptions();
  bind();
  render();
  await loadConfig();
  try {
    state.token = await getSessionAccessToken();
  } catch {
    state.token = '';
  }
  if (!state.token) {
    renderSignedOut();
    return;
  }
  try {
    await loadStatus();
    await confirmFeeIfReturning();
    el('signin-link').textContent = 'Signed in';
    el('signin-link').href = '/educator-portal';
  } catch (error) {
    if (error.status === 403) {
      renderNotTutor();
      return;
    }
    showNote(el('application-error'), error.message || 'Your verification status could not be loaded.');
  }
}

start();
