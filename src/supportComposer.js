import './supportComposer.css';

const ENDPOINT = '/api/guardian/contact';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_MESSAGE = 10;

const TOPICS = [
  ['support', 'Account and learning support'],
  ['billing', 'Plans and payments'],
  ['safety', 'Safety or privacy concern'],
  ['other', 'Something else'],
];

const icons = {
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12h13M11 6l6 6-6 6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="10" width="16" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m5 13 4 4L19 7"/></svg>',
};

let openDialog = null;

export function validateSupportMessage({ email, message }) {
  if (!EMAIL_PATTERN.test(String(email || '').trim())) return 'Enter a valid email address.';
  if (String(message || '').trim().length < MIN_MESSAGE) return 'Write a little more so we can help you.';
  return '';
}

function closeComposer(dialog) {
  if (!dialog?.isConnected) return;
  dialog.remove();
  document.body.classList.remove('id-composer-open');
  document.removeEventListener('keydown', dialog.handleKeydown);
  dialog.returnFocus?.focus?.();
  if (openDialog === dialog) openDialog = null;
}

function buildComposer(options) {
  const dialog = document.createElement('div');
  dialog.className = 'id-composer-backdrop';
  dialog.setAttribute('data-support-composer', '');
  dialog.innerHTML = `<section class="id-composer-card" role="dialog" aria-modal="true" aria-labelledby="idComposerTitle" aria-describedby="idComposerLead">
    <div class="id-composer-head">
      <div>
        <span class="id-composer-eyebrow">Message the Idilewa team</span>
        <h2 class="id-composer-title" id="idComposerTitle">Send us a message</h2>
      </div>
      <button type="button" class="id-composer-close" data-composer-close aria-label="Close message form">${icons.close}</button>
    </div>
    <p class="id-composer-lead" id="idComposerLead">Your message goes straight to the Idilewa team from this page. We reply to the email address you give us.</p>
    <form class="id-composer-form" novalidate>
      <input class="id-composer-honeypot" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="id-composer-row">
        <label class="id-composer-field">Your name
          <input name="name" type="text" maxlength="80" autocomplete="name" value="${escapeAttribute(options.name)}">
        </label>
        <label class="id-composer-field">Email address
          <input name="email" type="email" maxlength="254" autocomplete="email" required value="${escapeAttribute(options.email)}">
        </label>
      </div>
      <label class="id-composer-field">What is this about?
        <select name="topic">${TOPICS.map(([value, label]) => `<option value="${value}"${value === options.topic ? ' selected' : ''}>${label}</option>`).join('')}</select>
      </label>
      <label class="id-composer-field">Your message
        <textarea name="message" rows="5" maxlength="2000" required placeholder="Tell us what happened and how we can help.">${escapeText(options.message)}</textarea>
      </label>
      <p class="id-composer-hint">${icons.lock} Do not include a child’s full name, password, home address or other private details.</p>
      <p class="id-composer-feedback" data-composer-feedback role="status" aria-live="polite"></p>
      <button type="submit" class="id-composer-submit">${icons.send} Send message</button>
    </form>
  </section>`;

  const form = dialog.querySelector('form');
  const feedback = dialog.querySelector('[data-composer-feedback]');
  const submitButton = dialog.querySelector('.id-composer-submit');

  const setFeedback = (message, isError = true) => {
    feedback.textContent = message;
    feedback.classList.toggle('is-error', isError);
  };

  const showSent = (message) => {
    const done = document.createElement('div');
    done.className = 'id-composer-done';
    done.innerHTML = `<span class="id-composer-done-icon">${icons.check}</span>
      <h3>Message sent</h3>
      <p>${escapeText(message)}</p>`;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'id-composer-submit';
    close.textContent = 'Close';
    close.addEventListener('click', () => closeComposer(dialog));
    done.append(close);
    form.replaceWith(done);
    close.focus();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    if (String(data.get('website') || '').trim()) {
      setFeedback('The message could not be sent.');
      return;
    }
    const email = String(data.get('email') || '').trim();
    const message = String(data.get('message') || '').trim();
    const problem = validateSupportMessage({ email, message });
    if (problem) {
      setFeedback(problem);
      form.querySelector(`[name="${EMAIL_PATTERN.test(email) ? 'message' : 'email'}"]`)?.focus();
      return;
    }
    submitButton.disabled = true;
    submitButton.textContent = 'Sending message…';
    setFeedback('', false);
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: String(data.get('name') || '').trim(),
          email,
          topic: String(data.get('topic') || 'support'),
          message,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.error || 'Your message could not be sent. Please try again.');
      showSent(result.message || 'We have your message and will reply by email.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Your message could not be sent. Please try again.');
      submitButton.disabled = false;
      submitButton.innerHTML = `${icons.send} Send message`;
    }
  });

  dialog.querySelectorAll('[data-composer-close]').forEach((button) => {
    button.addEventListener('click', () => closeComposer(dialog));
  });
  dialog.addEventListener('mousedown', (event) => {
    if (event.target === dialog) closeComposer(dialog);
  });
  dialog.handleKeydown = (event) => {
    if (event.key === 'Escape') closeComposer(dialog);
  };
  document.addEventListener('keydown', dialog.handleKeydown);
  dialog.returnFocus = document.activeElement;
  return dialog;
}

export function openSupportComposer(options = {}) {
  if (openDialog) closeComposer(openDialog);
  const dialog = buildComposer(options);
  document.body.append(dialog);
  document.body.classList.add('id-composer-open');
  openDialog = dialog;
  requestAnimationFrame(() => {
    const target = dialog.querySelector('input[name="name"]:not([value=""]), input[name="email"], textarea[name="message"]');
    target?.focus();
  });
  return dialog;
}

function escapeAttribute(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Support links across the site keep their mailto fallback for no-JS visitors;
// with JavaScript running they open the composer so nothing leaves for Gmail.
if (typeof document !== 'undefined' && !window.__idilewaSupportComposerBound) {
  window.__idilewaSupportComposerBound = true;
  document.addEventListener('click', (event) => {
    const trigger = event.target instanceof Element ? event.target.closest('[data-support-message]') : null;
    if (!trigger) return;
    event.preventDefault();
    const subject = trigger.getAttribute('data-support-topic') || 'support';
    openSupportComposer({
      topic: TOPICS.some(([value]) => value === subject) ? subject : 'support',
      message: trigger.getAttribute('data-support-prefill') || '',
    });
  });
}
