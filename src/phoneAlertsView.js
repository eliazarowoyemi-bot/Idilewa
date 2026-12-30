import './phoneAlerts.css';

const icons = {
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9Z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m21 3-7 18-4-7-7-4 18-7Z"/><path d="M21 3 10 14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

const COPY = {
  parent: {
    title: 'Family updates, right on this device.',
    lead: 'Broadcasts, family tasks and lesson reminders arrive as quiet notifications — no SMS charges.',
    task: 'Family tasks',
    taskCopy: 'New work and reminders from your family dashboard.',
    account: 'Keep your contact details current.',
    accountCopy: 'Update your phone number and account details whenever they change.',
  },
  child: {
    title: 'Your learning updates, right on this device.',
    lead: 'Lesson reminders and family updates arrive as quiet notifications — no SMS charges.',
    task: 'Family tasks',
    taskCopy: 'New work and gentle reminders from your family dashboard.',
    account: 'Keep your details current.',
    accountCopy: 'Your profile and guardian link live in your account settings.',
  },
  tutor: {
    title: 'Teaching updates, right on this device.',
    lead: 'Broadcasts, lesson reminders and family updates arrive as quiet notifications — no SMS charges.',
    task: 'Connection updates',
    taskCopy: 'New learner requests and family approvals.',
    account: 'Keep your contact details current.',
    accountCopy: 'Update your profile and availability so families always know how to reach you.',
  },
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

export function phoneAlertsMarkup({ context = 'parent', phone = '', accountHref = '#/parent-settings' } = {}) {
  const copy = COPY[context] || COPY.parent;
  const savedPhone = String(phone || '').trim();
  return `<div class="pa-shell">
    <section class="pa-hero">
      <div class="pa-hero-copy">
        <span class="pa-eyebrow">Phone alerts</span>
        <h1 class="pa-title">${escapeHtml(copy.title)}</h1>
        <p class="pa-lead">${escapeHtml(copy.lead)}</p>
      </div>
      <span class="pa-art" aria-hidden="true">${icons.bell}</span>
    </section>
    <div class="pa-grid">
      <section class="pa-card pa-card-action">
        <div class="pa-card-top"><span class="pa-eyebrow">This device</span><span class="pa-status"><i></i> Ready to connect</span></div>
        <h2>Turn on notifications</h2>
        <p>Allow notifications when your browser asks, and keep this device signed in. You can turn them off in your browser settings at any time.</p>
        <button type="button" class="pa-button" data-phone-alerts><span data-phone-alerts-label>Turn on phone alerts</span></button>
        <p class="pa-hint">Free web notifications. They appear in your notification centre, not as SMS.</p>
      </section>
      <section class="pa-card">
        <h2>What you will receive</h2>
        <ul class="pa-list">
          <li><span class="pa-list-icon">${icons.send}</span><div><strong>Broadcasts</strong><span>Important updates from the Idilewa team.</span></div></li>
          <li><span class="pa-list-icon">${icons.check}</span><div><strong>${escapeHtml(copy.task)}</strong><span>${escapeHtml(copy.taskCopy)}</span></div></li>
          <li><span class="pa-list-icon">${icons.calendar}</span><div><strong>Lesson reminders</strong><span>Timely nudges so nothing slips past.</span></div></li>
        </ul>
      </section>
      <section class="pa-card pa-card-wide">
        <div><span class="pa-eyebrow">Your account</span><h2>${escapeHtml(copy.account)}</h2><p>${savedPhone ? `Saved as ${escapeHtml(savedPhone)}. It is used for account contact, not for SMS delivery.` : escapeHtml(copy.accountCopy)}</p></div>
        <a class="pa-link" href="${escapeHtml(accountHref)}">Manage account details ${icons.arrow}</a>
      </section>
    </div>
    <p class="pa-note">${icons.lock} Phone alerts use secure web push. On iPhone, add idilewa.com to the Home Screen and open it from that icon before turning alerts on. On Android, use Chrome and allow notifications for this site.</p>
  </div>`;
}
