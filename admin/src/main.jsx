import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { BROADCAST_TEMPLATES } from './broadcastTemplates.js';

const NAV = [
  { id: 'overview', label: 'Overview', note: 'Live operations' },
  { id: 'activity', label: 'Activity', note: 'Every event' },
  { id: 'broadcast', label: 'Broadcasts', note: 'Email and phone alerts', roles: ['super_admin', 'operations'] },
  { id: 'people', label: 'People', note: 'Learners, parents, tutors' },
  { id: 'learning', label: 'Learning', note: 'Progress and practice' },
  { id: 'tutoring', label: 'Tutoring & Zoom', note: 'Lessons and meetings' },
  {
    id: 'safeguarding',
    label: 'Safeguarding',
    note: 'Watch live lessons',
    roles: ['super_admin', 'operations', 'safeguarding', 'auditor'],
  },
  { id: 'payments', label: 'Payments', note: 'Checkout and plans', financeOnly: true },
  { id: 'families', label: 'Families', note: 'Tasks and rewards' },
  { id: 'ai', label: 'AI & Voice', note: 'Providers and usage' },
  { id: 'security', label: 'Security & Audit', note: 'Admin trail', roles: ['super_admin', 'auditor'] },
  { id: 'system', label: 'System health', note: 'Webhooks and jobs', roles: ['super_admin', 'operations', 'auditor'] },
  { id: 'settings', label: 'Settings', note: 'Roles and access', roles: ['super_admin'] },
];

async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'The admin service did not answer.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function roleLabel(role) {
  return ({
    super_admin: 'Super Admin',
    operations: 'Operations',
    finance: 'Finance',
    safeguarding: 'Safeguarding',
    auditor: 'Auditor',
    institution: 'Institution',
    tutor: 'Tutor',
    educator: 'Tutor',
    child: 'Learner',
    adult: 'Adult learner',
    parent: 'Parent',
  })[role] || role || 'Unknown';
}

function formatMoney(amount, currency) {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP' }).format(value);
  } catch {
    return `${currency || ''} ${value.toFixed(2)}`.trim();
  }
}

function formatMinorMoney(amountMinor, currency) {
  let digits = 2;
  try {
    digits = new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP' }).resolvedOptions().maximumFractionDigits;
  } catch {
    digits = 2;
  }
  return formatMoney((Number(amountMinor) || 0) / (10 ** digits), currency);
}

function Icon({ name }) {
  const paths = {
    overview: 'M4 13h6V4H4v9Zm10 7h6V11h-6v9ZM4 20h6v-3H4v3Zm10-13h6V4h-6v3Z',
    activity: 'M3 12h4l2-7 4 14 2-7h6',
    broadcast: 'M4 11v3a1 1 0 0 0 1 1h2l4 3V7L7 10H5a1 1 0 0 0-1 1Zm11-4a5 5 0 0 1 0 10',
    people: 'M16 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 4 18.5V20m6-9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7-1a3 3 0 0 0 0-6',
    learning: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Zm0 0V3m4 5h8m-8 4h6',
    tutoring: 'M4 6h16v10H4V6Zm5 14h6m-3-4v4M8 10h8',
    safeguarding: 'M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Zm-2.5 9.5 2 2 4-4',
    payments: 'M3 6h18v12H3V6Zm0 4h18M7 15h3',
    families: 'M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10Z',
    ai: 'M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M18 6l-2 2M8 16l-2 2m8-8a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
    security: 'M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Zm-3 9 2 2 4-4',
    system: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4',
    settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8-3.5-2.1-.4a6 6 0 0 0-.7-1.6l1.1-1.9-1.9-1.9-1.9 1.1a6 6 0 0 0-1.6-.7L12 4h-2.7l-.4 2.1a6 6 0 0 0-1.6.7L5.4 5.7 3.5 7.6l1.1 1.9a6 6 0 0 0-.7 1.6L1.8 12v2.7l2.1.4a6 6 0 0 0 .7 1.6l-1.1 1.9 1.9 1.9 1.9-1.1a6 6 0 0 0 1.6.7l.4 2.1H12l.4-2.1a6 6 0 0 0 1.6-.7l1.9 1.1 1.9-1.9-1.1-1.9a6 6 0 0 0 .7-1.6l2.1-.4V12Z',
  };
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name] || paths.overview} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api('auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onLogin(result.admin);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="brand-lockup">
          <div className="brand-mark">Ì</div>
          <div>
            <p className="eyebrow">Idilewa operations</p>
            <h1 id="login-title">Admin console</h1>
          </div>
        </div>
        <p className="login-lede">
          A private view of the people, lessons, payments and safety signals behind Idilewa.
        </p>
        <form onSubmit={submit} className="login-form">
          <label>
            <span>Admin email</span>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required autoFocus />
          </label>
          <label>
            <span>Password</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Checking access…' : 'Sign in'}
          </button>
        </form>
        <p className="fine-print">Allowlisted admins only. Every sign-in and administrative action is recorded.</p>
      </section>
      <aside className="login-aside" aria-hidden="true">
        <div className="orbit orbit-one" />
        <div className="orbit orbit-two" />
        <div className="aside-copy">
          <span className="aside-kicker">Operations, not guesswork</span>
          <strong>One calm place for the whole learning day.</strong>
          <span>Children learning. Families approving. Tutors teaching. Payments settling.</span>
        </div>
      </aside>
    </main>
  );
}

function SetupNotice({ error }) {
  return (
    <div className="setup-notice" role="status">
      <strong>Admin console setup is incomplete.</strong>
      <span>{error}</span>
      <span>Apply the admin migration and set the admin environment variables. No public site changes are needed.</span>
    </div>
  );
}

function Overview({ onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api('overview')
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); });
    return () => { live = false; };
  }, []);

  if (error) return <SetupNotice error={error} />;
  if (!data) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const { stats, events, systemEvents } = data;
  const cards = [
    { label: 'People', value: stats.profiles, hint: 'All accounts' },
    { label: 'Active children', value: stats.children, hint: 'Learning profiles' },
    { label: 'Active plans', value: stats.subscriptions, hint: 'Paid subscriptions' },
    { label: 'Payments', value: stats.payments, hint: 'Succeeded' },
    { label: 'Events today', value: stats.todayEvents, hint: 'Since midnight UTC' },
    { label: 'Admins', value: stats.admins, hint: 'Active access' },
  ];

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 1 · foundation</p>
          <h1>Good morning. Here is the pulse.</h1>
          <p className="muted">The admin console is connected to the production data layer. Dashboards expand in Phase 3 and 4.</p>
        </div>
        <button className="ghost-button" type="button" onClick={() => window.location.reload()}>Refresh</button>
      </div>
      <section className="stat-grid" aria-label="Overview statistics">
        {cards.map((card) => (
          <article className="stat-card" key={card.label}>
            <span>{card.label}</span>
            <strong>{Number(card.value || 0).toLocaleString()}</strong>
            <small>{card.hint}</small>
          </article>
        ))}
      </section>
      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Live stream</p>
              <h2>Recent activity</h2>
            </div>
            <button className="text-button" type="button" onClick={() => onNavigate('activity')}>View all →</button>
          </div>
          {events.length ? (
            <div className="event-list">
              {events.slice(0, 8).map((event) => (
                <article className="event-row" key={event.id}>
                  <span className={`event-dot ${event.event_type?.startsWith('payment') ? 'money' : event.event_type?.startsWith('auth') ? 'auth' : ''}`} />
                  <div>
                    <strong>{event.event_type}</strong>
                    <small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small>
                  </div>
                  <span className="event-source">{event.source || 'app'}</span>
                </article>
              ))}
            </div>
          ) : <Empty text="No activity has been recorded yet. Phase 2 will connect sign-ins, learning and lessons." />}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Safety net</p>
              <h2>System signals</h2>
            </div>
          </div>
          {systemEvents.length ? (
            <div className="event-list">
              {systemEvents.map((event) => (
                <article className="event-row" key={event.id}>
                  <span className={`event-dot ${event.severity === 'error' || event.severity === 'critical' ? 'danger' : ''}`} />
                  <div>
                    <strong>{event.message}</strong>
                    <small>{event.source} · {formatDate(event.occurred_at)}</small>
                  </div>
                  <span className="event-source">{event.severity}</span>
                </article>
              ))}
            </div>
          ) : <Empty text="No provider or webhook failures recorded." />}
        </section>
      </div>
    </div>
  );
}


function BroadcastTemplateIcon({ template }) {
  return (
    <svg className="broadcast-template-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={template.icon} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Broadcast() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [templateId, setTemplateId] = useState(BROADCAST_TEMPLATES[0].id);
  const [form, setForm] = useState(() => {
    const template = BROADCAST_TEMPLATES[0];
    return {
      subject: template.subject,
      title: template.title,
      body: template.body,
      ctaLabel: template.ctaLabel,
      ctaUrl: template.ctaUrl,
      pushUrl: template.pushUrl,
    };
  });
  const [audience, setAudience] = useState('all');
  const [channels, setChannels] = useState(['email', 'push']);
  const [preview, setPreview] = useState('email');
  const [reviewed, setReviewed] = useState(false);
  const [sending, setSending] = useState(false);
  const template = BROADCAST_TEMPLATES.find((item) => item.id === templateId) || BROADCAST_TEMPLATES[0];

  async function refresh() {
    try {
      const payload = await api('broadcast');
      setData(payload);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function chooseTemplate(next) {
    setTemplateId(next.id);
    setForm({
      subject: next.subject,
      title: next.title,
      body: next.body,
      ctaLabel: next.ctaLabel,
      ctaUrl: next.ctaUrl,
      pushUrl: next.pushUrl,
    });
    setReviewed(false);
    setNotice('');
  }

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setReviewed(false);
  }

  function toggleChannel(channel) {
    setChannels((current) => current.includes(channel)
      ? current.filter((item) => item !== channel)
      : [...current, channel]);
    setReviewed(false);
  }

  async function send(event) {
    event.preventDefault();
    if (!reviewed || sending) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const result = await api('broadcast/send', {
        method: 'POST',
        body: JSON.stringify({
          template: templateId,
          audience,
          channels,
          subject: form.subject,
          title: form.title,
          body: form.body,
          ctaLabel: form.ctaLabel,
          ctaUrl: form.ctaUrl,
          pushUrl: form.pushUrl,
        }),
      });
      const delivery = result.delivery || {};
      setNotice(`${result.message} ${Number(delivery.emailSent || 0).toLocaleString()} emails and ${Number(delivery.pushSent || 0).toLocaleString()} phone alerts delivered.`);
      setReviewed(false);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  if (error && !data) return <SetupNotice error={error} />;
  if (!data) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const audienceOptions = [
    ['all', 'Everyone', data.stats.audiences?.all ?? data.stats.people],
    ['parents', 'Parents', data.stats.audiences?.parents ?? 0],
    ['tutors', 'Tutors', data.stats.audiences?.tutors ?? 0],
    ['learners', 'Learners', data.stats.audiences?.learners ?? 0],
    ['adults', 'Adult learners', data.stats.audiences?.adults ?? 0],
  ];
  const audienceCount = data.stats.audiences?.[audience] ?? data.stats.people;
  const canSend = Boolean(form.subject.trim() && form.title.trim() && form.body.trim()
    && channels.length && reviewed && !sending);

  return (
    <div className="page-stack broadcast-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Reach every family</p>
          <h1>Broadcast studio</h1>
          <p className="muted">Write once, then send a polished email and a phone alert to the people who chose to hear from Ìdíléwa.</p>
        </div>
        <button className="ghost-button" type="button" onClick={() => void refresh()}>Refresh audience</button>
      </div>

      <section className="broadcast-stats" aria-label="Broadcast audience">
        <article><span>People</span><strong>{Number(data.stats.people || 0).toLocaleString()}</strong><small>Accounts in the studio</small></article>
        <article><span>Email reach</span><strong>{Number(data.stats.emails || 0).toLocaleString()}</strong><small>Addresses ready</small></article>
        <article><span>Phone numbers</span><strong>{Number(data.stats.phones || 0).toLocaleString()}</strong><small>Collected at signup</small></article>
        <article><span>Phone alert devices</span><strong>{Number(data.stats.pushDevices || 0).toLocaleString()}</strong><small>{data.channels?.pushProvider === 'firebase' ? 'Firebase devices' : data.channels?.pushProvider === 'webpush' ? 'Web Push fallback devices' : 'Not configured'}</small></article>
        <article><span>Broadcasts sent</span><strong>{Number(data.stats.sent || 0).toLocaleString()}</strong><small>All time</small></article>
      </section>

      {notice && <p className="broadcast-notice" role="status">{notice}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="broadcast-layout">
        <form className="broadcast-compose" onSubmit={send}>
          <section className="broadcast-section">
            <div className="broadcast-section-heading">
              <div><span className="broadcast-step">01</span><h2>Choose a template</h2></div>
              <small>Each one is designed for the message.</small>
            </div>
            <div className="broadcast-template-grid">
              {BROADCAST_TEMPLATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`broadcast-template-card ${item.id === templateId ? 'is-selected' : ''}`}
                  style={{ '--template-accent': item.accent, '--template-soft': item.soft }}
                  onClick={() => chooseTemplate(item)}
                  aria-pressed={item.id === templateId}
                >
                  <span className="broadcast-template-mark"><BroadcastTemplateIcon template={item} /></span>
                  <span><strong>{item.name}</strong><small>{item.note}</small></span>
                </button>
              ))}
            </div>
          </section>

          <section className="broadcast-section">
            <div className="broadcast-section-heading">
              <div><span className="broadcast-step">02</span><h2>Choose who hears it</h2></div>
              <small>{Number(audienceCount || 0).toLocaleString()} people in this audience</small>
            </div>
            <div className="broadcast-audience-grid">
              {audienceOptions.map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  className={`broadcast-audience-card ${audience === value ? 'is-selected' : ''}`}
                  onClick={() => { setAudience(value); setReviewed(false); }}
                  aria-pressed={audience === value}
                >
                  <strong>{label}</strong><span>{Number(count || 0).toLocaleString()}</span>
                </button>
              ))}
            </div>
            <div className="broadcast-channel-row">
              <button type="button" className={`broadcast-channel ${channels.includes('email') ? 'is-selected' : ''}`} onClick={() => toggleChannel('email')} aria-pressed={channels.includes('email')}>
                <span className="broadcast-channel-dot" /><span><strong>Email</strong><small>Arrives in the inbox</small></span>
              </button>
              <button type="button" className={`broadcast-channel ${channels.includes('push') ? 'is-selected' : ''}`} onClick={() => toggleChannel('push')} aria-pressed={channels.includes('push')}>
                <span className="broadcast-channel-dot" /><span><strong>Phone alert</strong><small>Firebase Web Push</small></span>
              </button>
            </div>
            <p className="broadcast-hint">Phone alerts use {data.channels?.pushProvider === 'firebase' ? 'Firebase Cloud Messaging' : 'standard Web Push because Firebase is not configured yet'} and appear in the device notification centre after a learner, parent or tutor turns them on. This free channel does not send SMS.</p>
          </section>

          <section className="broadcast-section">
            <div className="broadcast-section-heading">
              <div><span className="broadcast-step">03</span><h2>Write the message</h2></div>
              <small>Warm, clear, and short enough to read on a phone.</small>
            </div>
            <div className="broadcast-fields">
              <label><span>Email subject</span><input value={form.subject} onChange={(event) => update('subject', event.target.value)} maxLength="160" required /></label>
              <label><span>Headline</span><input value={form.title} onChange={(event) => update('title', event.target.value)} maxLength="120" required /></label>
              <label className="broadcast-field-wide"><span>Message</span><textarea value={form.body} onChange={(event) => update('body', event.target.value)} rows="8" maxLength="4000" required /><small>{form.body.length.toLocaleString()} / 4,000 characters</small></label>
              <label><span>Button label</span><input value={form.ctaLabel} onChange={(event) => update('ctaLabel', event.target.value)} maxLength="60" /></label>
              <label><span>Button link</span><input value={form.ctaUrl} onChange={(event) => update('ctaUrl', event.target.value)} maxLength="500" /></label>
              <label className="broadcast-field-wide"><span>Phone alert destination</span><input value={form.pushUrl} onChange={(event) => update('pushUrl', event.target.value)} maxLength="500" placeholder="/" /><small>Use a path such as /pricing.html or /family-tasks.</small></label>
            </div>
          </section>

          <section className="broadcast-review">
            <label className="broadcast-review-check">
              <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
              <span>I have reviewed this message and want to send it to {Number(audienceCount || 0).toLocaleString()} people.</span>
            </label>
            <button className="broadcast-send" type="submit" disabled={!canSend}>
              {sending ? 'Sending live…' : 'Send broadcast'}
            </button>
            <small>Email delivery uses the existing Brevo account. Phone alerts use Firebase Cloud Messaging (free Web Push). No payment is started by this button.</small>
          </section>
        </form>

        <aside className="broadcast-preview-column">
          <div className="broadcast-preview-card">
            <div className="broadcast-preview-tabs">
              <button type="button" className={preview === 'email' ? 'active' : ''} onClick={() => setPreview('email')}>Email preview</button>
              <button type="button" className={preview === 'phone' ? 'active' : ''} onClick={() => setPreview('phone')}>Phone preview</button>
            </div>
            {preview === 'email' ? (
              <div className="broadcast-email-preview" style={{ '--preview-accent': template.accent, '--preview-soft': template.soft }}>
                <div className="broadcast-email-top">
                  <div className="broadcast-email-brand"><span className="broadcast-email-logo">Ì</span><span><strong>Ìdíléwa</strong><small>Our language. Our future.</small></span></div>
                  <em>{template.name}</em>
                </div>
                <div className="broadcast-email-hero">
                  <small>{template.name}</small>
                  <h3>{form.title || 'Your headline appears here'}</h3>
                </div>
                <div className="broadcast-email-body">
                  {(form.body || 'Your message will appear here.').split(/\n{2,}/).filter(Boolean).map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                  <span className="broadcast-email-button">{form.ctaLabel || 'Open Ìdíléwa'}</span>
                </div>
                <div className="broadcast-email-foot">You received this because you have an Ìdíléwa account.</div>
              </div>
            ) : (
              <div className="broadcast-phone-preview">
                <div className="broadcast-phone-status"><span>9:41</span><span>Ìdíléwa alert</span><span>•••</span></div>
                <div className="broadcast-phone-notification">
                  <span className="broadcast-phone-app">Ì</span>
                  <div><strong>{form.title || 'Your headline'}</strong><p>{form.body || 'Your phone alert message appears here.'}</p><small>now · Ìdíléwa</small></div>
                </div>
                <p>Phone alerts are shown in the notification centre through Firebase. They are free web notifications, not SMS.</p>
              </div>
            )}
          </div>
          <div className="broadcast-preview-note">
            <strong>What will send</strong>
            <span>{channels.includes('email') ? 'Email to every address in this audience.' : 'Email is off.'}</span>
            <span>{channels.includes('push') ? `${Number(data.stats.pushDevices || 0).toLocaleString()} opted-in devices will receive a phone alert.` : 'Phone alerts are off.'}</span>
          </div>
        </aside>
      </div>

      <section className="panel broadcast-history">
        <div className="panel-heading"><div><p className="eyebrow">Sent from the studio</p><h2>Broadcast history</h2></div><span className="muted">The latest 20</span></div>
        {data.recent?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Message</th><th>Audience</th><th>Channels</th><th>Delivered</th><th>Status</th><th>When</th></tr></thead>
              <tbody>
                {data.recent.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.title}</strong><div className="muted">{item.subject}</div></td>
                    <td>{item.audience}</td>
                    <td>{Array.isArray(item.channels) ? item.channels.join(' + ') : '—'}</td>
                    <td>{Number(item.email_sent || 0).toLocaleString()} email · {Number(item.push_sent || 0).toLocaleString()} alert</td>
                    <td><span className={`status-chip ${item.status === 'failed' ? 'danger' : ''}`}>{item.status}</span></td>
                    <td>{formatDate(item.sent_at || item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No broadcasts yet. Your first one will appear here." />}
      </section>
    </div>
  );
}

function Activity() {
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api('events?limit=100')
      .then((payload) => setEvents(payload.events || []))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);
  if (error) return <SetupNotice error={error} />;
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Audit stream</p>
          <h1>Every activity, in one place.</h1>
          <p className="muted">Sign-ins, learning, lessons and payments will appear here as Phase 2 instruments the app.</p>
        </div>
      </div>
      <section className="panel">
        {loading ? <div className="loading-line" /> : events.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Event</th><th>Actor</th><th>Route</th><th>Source</th></tr></thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td>{formatDate(event.occurred_at)}</td>
                    <td><span className="event-name">{event.event_type}</span></td>
                    <td>{event.actor_role || 'system'}</td>
                    <td className="mono">{event.route || '—'}</td>
                    <td>{event.source || 'app'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No events recorded yet." />}
      </section>
    </div>
  );
}


const PEOPLE_TABS = [
  { id: 'all', label: 'Everyone' },
  { id: 'learner', label: 'Learners' },
  { id: 'parent', label: 'Parents' },
  { id: 'educator', label: 'Tutors' },
  { id: 'institution', label: 'Institutions' },
];

function People() {
  const [role, setRole] = useState('all');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState('');
  const [offset, setOffset] = useState(0);
  const pageSize = 50;

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ role, limit: String(pageSize), offset: String(offset) });
    if (submittedSearch) params.set('search', submittedSearch);
    api(`people?${params.toString()}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [role, submittedSearch, offset]);

  const counts = data?.counts || {};
  const tabCount = (id) => {
    if (id === 'all') return counts.all;
    if (id === 'learner') return counts.learners;
    if (id === 'parent') return counts.parents;
    if (id === 'educator') return counts.educators;
    if (id === 'institution') return counts.institutions;
    return null;
  };

  function submit(event) {
    event.preventDefault();
    setOffset(0);
    setSubmittedSearch(search.trim());
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 3 · People</p>
          <h1>Every person, one calm record.</h1>
          <p className="muted">Find a learner, parent or tutor and see the relationships, plan and recent activity behind the account. Parent-created child profiles appear inside the parent record.</p>
        </div>
        <form className="people-search" onSubmit={submit}>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or email"
            aria-label="Search people by name or email"
          />
          <button className="ghost-button" type="submit">Search</button>
          {submittedSearch && (
            <button className="text-button" type="button" onClick={() => { setSearch(''); setSubmittedSearch(''); setOffset(0); }}>Clear</button>
          )}
        </form>
      </div>

      <div className="people-tabs" role="tablist" aria-label="People filters">
        {PEOPLE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={role === tab.id}
            className={`people-tab ${role === tab.id ? 'active' : ''}`}
            onClick={() => { setRole(tab.id); setOffset(0); }}
          >
            {tab.label}
            {Number.isFinite(tabCount(tab.id)) && <span>{Number(tabCount(tab.id)).toLocaleString()}</span>}
          </button>
        ))}
      </div>

      {error ? <SetupNotice error={error} /> : (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{submittedSearch ? `Search · ${submittedSearch}` : 'Directory'}</p>
              <h2>{Number(data?.total || 0).toLocaleString()} people</h2>
            </div>
            <span className="muted">{loading ? 'Loading…' : `Showing ${data?.people?.length || 0}`}</span>
          </div>
          {loading && !data ? <div className="loading-line" /> : data?.people?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Person</th><th>Role</th><th>Email</th><th>Points</th><th>Joined</th><th /></tr></thead>
                <tbody>
                  {data.people.map((person) => (
                    <tr key={person.id}>
                      <td>
                        <button className="person-name" type="button" onClick={() => setSelectedId(person.id)}>
                          <span className="person-avatar">{(person.name || '?').slice(0, 1).toUpperCase()}</span>
                          <span><strong>{person.name}</strong><small className="mono">{person.id.slice(0, 8)}</small></span>
                        </button>
                      </td>
                      <td><span className={`role-pill role-${person.role}`}>{roleLabel(person.role)}</span></td>
                      <td>{person.email || person.emailMasked || '—'}</td>
                      <td className="mono">{Number(person.points || 0).toLocaleString()}</td>
                      <td>{formatDate(person.createdAt)}</td>
                      <td><button className="text-button" type="button" onClick={() => setSelectedId(person.id)}>Open →</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No people match this filter yet." />}
          {data && data.total > pageSize && (
            <div className="people-pagination">
              <button className="ghost-button small" type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</button>
              <span className="muted">{offset + 1}–{Math.min(offset + pageSize, data.total)} of {Number(data.total).toLocaleString()}</span>
              <button className="ghost-button small" type="button" disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>Next</button>
            </div>
          )}
        </section>
      )}

      {selectedId && <PersonDrawer personId={selectedId} onClose={() => setSelectedId('')} />}
    </div>
  );
}

function PersonDrawer({ personId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`people/${personId}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [personId]);

  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside className="person-drawer" role="dialog" aria-modal="true" aria-label="Person record" onMouseDown={(event) => event.stopPropagation()}>
        <div className="drawer-top">
          <span className="eyebrow">Person record</span>
          <button className="ghost-button small" type="button" onClick={onClose}>Close</button>
        </div>
        {loading ? <div className="loading-line" /> : error ? <SetupNotice error={error} /> : data && (
          <>
            <header className="person-header">
              <span className="person-avatar large">{(data.person.name || '?').slice(0, 1).toUpperCase()}</span>
              <div>
                <h2>{data.person.name}</h2>
                <p className="muted">{roleLabel(data.person.role)} · joined {formatDate(data.person.createdAt)}</p>
                <p className="mono">{data.person.email || data.person.emailMasked || 'No email on file'}</p>
              </div>
            </header>

            <div className="detail-stats">
              <div><span>Points</span><strong>{Number(data.person.points || 0).toLocaleString()}</strong></div>
              <div><span>Streak</span><strong>{Number(data.person.streak || 0).toLocaleString()}</strong></div>
              {data.capabilities?.isLearner && <div><span>Lessons done</span><strong>{Number(data.progressCount || 0).toLocaleString()}</strong></div>}
              <div><span>Connections</span><strong>{data.connections?.length || 0}</strong></div>
            </div>

            {!data.capabilities?.canSeeEmail && (
              <p className="detail-note">Email addresses are masked for your role. A Super Admin, Operations or Safeguarding admin can see the full contact record.</p>
            )}

            {data.guardian && (
              <section className="detail-section">
                <h3>Guardian</h3>
                <div className="detail-card">
                  <strong>{data.guardian.learnerAlias || 'Learner'}</strong>
                  <span className="muted">{data.guardian.parentEmail || data.guardian.parentEmailMasked || 'No parent email'}</span>
                  <span className="status-chip">{data.guardian.status}</span>
                </div>
              </section>
            )}

            {data.parent && (
              <section className="detail-section">
                <h3>Parent account</h3>
                <div className="detail-card">
                  <strong>{data.parent.name}</strong>
                  <span className="muted">{data.parent.email || data.parent.emailMasked || 'No email on file'}</span>
                </div>
              </section>
            )}

            {data.children?.length > 0 && (
              <section className="detail-section">
                <h3>Children</h3>
                <div className="detail-list">
                  {data.children.map((child) => (
                    <div className="detail-card" key={child.id}>
                      <strong>{child.name}</strong>
                      <span className="muted">{child.ageGroup?.replace('_', '–')} · {child.status}</span>
                      <span className="muted">{child.preferredLanguages?.join(', ') || 'No language set'}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.connections?.length > 0 && (
              <section className="detail-section">
                <h3>Connections</h3>
                <div className="detail-list">
                  {data.connections.map((connection) => (
                    <div className="detail-card" key={connection.id}>
                      <strong>{connection.person?.name || 'Unknown person'}</strong>
                      <span className="muted">{roleLabel(connection.person?.role)} · {connection.direction === 'tutor' ? 'Tutor side' : 'Learner side'}</span>
                      <span className="status-chip">{connection.status}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.subscriptions?.length > 0 && (
              <section className="detail-section">
                <h3>Plan</h3>
                <div className="detail-list">
                  {data.subscriptions.map((subscription, index) => (
                    <div className="detail-card" key={`${subscription.plan}-${index}`}>
                      <strong>{subscription.plan} · {subscription.billingPeriod}</strong>
                      <span className="muted">{subscription.status}{subscription.currentPeriodEnd ? ` · renews ${formatDate(subscription.currentPeriodEnd)}` : ''}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.payments?.length > 0 && (
              <section className="detail-section">
                <h3>Recent payments</h3>
                <div className="detail-list">
                  {data.payments.map((payment) => (
                    <div className="detail-card" key={payment.id}>
                      <strong>{formatMoney(payment.amount, payment.currency)} · {payment.plan}</strong>
                      <span className="muted">{payment.status} · {formatDate(payment.paidAt || payment.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.lessons?.length > 0 && (
              <section className="detail-section">
                <h3>Lessons</h3>
                <div className="detail-list">
                  {data.lessons.map((lesson) => (
                    <div className="detail-card" key={lesson.id}>
                      <strong>{lesson.subject}</strong>
                      <span className="muted">{formatDate(lesson.startsAt)} · {lesson.durationMinutes} min · {lesson.status}</span>
                      <span className="status-chip">{lesson.role}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="detail-section">
              <h3>Recent activity</h3>
              {data.activity?.length ? (
                <div className="event-list">
                  {data.activity.map((event) => (
                    <article className="event-row" key={event.id}>
                      <span className={`event-dot ${event.event_type?.startsWith('payment') ? 'money' : event.event_type?.startsWith('auth') ? 'auth' : ''}`} />
                      <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                      <span className="event-source">{event.source || 'app'}</span>
                    </article>
                  ))}
                </div>
              ) : <Empty text="No activity recorded for this person yet." />}
            </section>
          </>
        )}
      </aside>
    </div>
  );
}


const RANGE_OPTIONS = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

function Learning() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`learning?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const stats = data?.stats || {};
  const languages = data?.languages || [];
  const maxLanguage = Math.max(1, ...languages.map((item) => item.count));

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 4 · Learning</p>
          <h1>Practice, progress and the languages in use.</h1>
          <p className="muted">A read-only view of completed lessons, voice checks and AI conversations. Transcripts, recordings and message bodies stay out of this surface.</p>
        </div>
        <label className="range-control">
          <span>Range</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      <section className="learning-stats" aria-label="Learning statistics">
        <article className="stat-card"><span>Lessons completed</span><strong>{Number(stats.lessonsCompleted || 0).toLocaleString()}</strong><small>Progress records in range</small></article>
        <article className="stat-card"><span>Active learners</span><strong>{Number(stats.activeLearners || 0).toLocaleString()}</strong><small>Learners with learning events</small></article>
        <article className="stat-card"><span>Voice attempts</span><strong>{Number(stats.voiceAttempts || 0).toLocaleString()}</strong><small>Pronunciation checks</small></article>
        <article className="stat-card"><span>XP awarded</span><strong>{Number(stats.xpPoints || 0).toLocaleString()}</strong><small>{Number(stats.xpAwards || 0).toLocaleString()} awards · sampled</small></article>
        <article className="stat-card"><span>AI conversations</span><strong>{Number(stats.aiConversations || 0).toLocaleString()}</strong><small>Updated in range</small></article>
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Language mix</p><h2>What learners are practising</h2></div></div>
          {languages.length ? (
            <div className="learning-bars">
              {languages.map((language) => (
                <div className="language-row" key={language.code}>
                  <div><strong>{language.label}</strong><span>{language.count.toLocaleString()}</span></div>
                  <div className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(4, (language.count / maxLanguage) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <Empty text="No language activity in this range yet." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Points leaders</p><h2>Top learners</h2></div></div>
          {data?.topLearners?.length ? (
            <div className="top-list">
              {data.topLearners.map((learner, index) => (
                <div className="top-row" key={learner.id}>
                  <span className="rank">{index + 1}</span>
                  <div><strong>{learner.name}</strong><small>{roleLabel(learner.role)} · {Number(learner.streak || 0)} day streak</small></div>
                  <strong>{Number(learner.points || 0).toLocaleString()}</strong>
                </div>
              ))}
            </div>
          ) : <Empty text="No learner points recorded yet." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Recent completions</p><h2>Lessons finished</h2></div></div>
        {data?.recentProgress?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Learner</th><th>Lesson</th><th>Type</th></tr></thead>
              <tbody>
                {data.recentProgress.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDate(row.completedAt)}</td>
                    <td>{row.learner?.name || 'Unknown learner'}</td>
                    <td className="mono">{row.lessonId}</td>
                    <td><span className="event-name">{row.lessonType}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No completed lessons in this range." />}
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Voice checks</p><h2>Recent pronunciation attempts</h2></div></div>
          {data?.recentVoice?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>Learner</th><th>Language</th><th>Score</th><th>Pitch</th></tr></thead>
                <tbody>
                  {data.recentVoice.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt)}</td>
                      <td>{row.learner?.name || 'Unknown learner'}</td>
                      <td>{row.language}</td>
                      <td className="mono">{row.score == null ? '—' : `${Math.round(row.score)}%`}</td>
                      <td className="mono">{row.pitchHz == null ? '—' : `${Math.round(row.pitchHz)} Hz`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No voice checks in this range." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">AI practice</p><h2>Recent conversations</h2></div></div>
          {data?.recentAi?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>Learner</th><th>Language</th></tr></thead>
                <tbody>
                  {data.recentAi.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.updatedAt)}</td>
                      <td>{row.learner?.name || 'Unknown learner'}</td>
                      <td>{row.language}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No AI conversations in this range." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live stream</p><h2>Learning activity</h2></div></div>
        {data?.activity?.length ? (
          <div className="event-list">
            {data.activity.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.includes('voice') ? 'money' : event.event_type?.includes('ai') ? 'auth' : ''}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'app'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No learning activity in this range." />}
      </section>
    </div>
  );
}


function Tutoring() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`tutoring?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const stats = data?.stats || {};
  const personName = (person, fallback) => person?.name || fallback;

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 4 · Tutoring & Zoom</p>
          <h1>Lessons, connections and the Zoom handoff.</h1>
          <p className="muted">A read-only view of tutor connections, bookings, lesson rooms and outcomes. Meeting passwords, start links and family emails stay on the server.</p>
        </div>
        <label className="range-control">
          <span>Range</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      <section className="tutoring-stats" aria-label="Tutoring statistics">
        <article className="stat-card"><span>Upcoming lessons</span><strong>{Number(stats.upcomingLessons || 0).toLocaleString()}</strong><small>Scheduled and not ended</small></article>
        <article className="stat-card"><span>Completed lessons</span><strong>{Number(stats.completedLessons || 0).toLocaleString()}</strong><small>Ended in range</small></article>
        <article className="stat-card"><span>Live now</span><strong>{Number(stats.liveLessons || 0).toLocaleString()}</strong><small>Started and not ended</small></article>
        <article className="stat-card"><span>Tutors</span><strong>{Number(stats.tutors || 0).toLocaleString()}</strong><small>Tutor profiles</small></article>
        <article className="stat-card"><span>Pending connections</span><strong>{Number(stats.pendingConnections || 0).toLocaleString()}</strong><small>Waiting for consent</small></article>
        <article className="stat-card"><span>Confirmed bookings</span><strong>{Number(stats.confirmedBookings || 0).toLocaleString()}</strong><small>Upcoming bookings</small></article>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Next on the calendar</p><h2>Upcoming lessons</h2></div>
          <span className="muted">{Number(stats.confirmedZoomSessions || 0).toLocaleString()} confirmed Zoom sessions in range</span>
        </div>
        {data?.upcoming?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Lesson</th><th>Tutor</th><th>Learner</th><th>State</th></tr></thead>
              <tbody>
                {data.upcoming.map((lesson) => (
                  <tr key={lesson.id}>
                    <td>{formatDate(lesson.startAt)}</td>
                    <td><strong>{lesson.topic}</strong><br /><span className="muted">{lesson.durationMinutes} min</span></td>
                    <td>{personName(lesson.tutor, 'Unassigned tutor')}</td>
                    <td>{personName(lesson.learner, lesson.learnerName)}</td>
                    <td>
                <span className="status-chip">{lesson.state}</span>
                {lesson.adminNotifiedAt
                  ? <><br /><span className="muted">Safeguarding told</span></>
                  : <><br /><span className="muted">Not announced</span></>}
              </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No upcoming lessons in this range." />}
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Consent</p><h2>Connection requests</h2></div></div>
          {data?.connections?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Opened</th><th>Tutor</th><th>Learner</th><th>Status</th></tr></thead>
                <tbody>
                  {data.connections.map((connection) => (
                    <tr key={connection.id}>
                      <td>{formatDate(connection.createdAt)}</td>
                      <td>{personName(connection.tutor, 'Unknown tutor')}</td>
                      <td>{personName(connection.learner, 'Unknown learner')}</td>
                      <td><span className="status-chip">{connection.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No connection requests in this range." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Teaching permission</p><h2>Recent decisions</h2></div></div>
          {data?.teachingRequests?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Decided</th><th>Tutor</th><th>Learner</th><th>Decision</th></tr></thead>
                <tbody>
                  {data.teachingRequests.map((request) => (
                    <tr key={request.id}>
                      <td>{formatDate(request.decidedAt)}</td>
                      <td>{personName(request.tutor, 'Unknown tutor')}</td>
                      <td>{personName(request.learner, 'Unknown learner')}</td>
                      <td><span className="status-chip">{request.decision}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No teaching decisions in this range." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Booked sessions</p><h2>Recent bookings</h2></div></div>
        {data?.bookings?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Starts</th><th>Subject</th><th>Tutor</th><th>Learner</th><th>Status</th></tr></thead>
              <tbody>
                {data.bookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>{formatDate(booking.startsAt)}</td>
                    <td>{booking.subject}</td>
                    <td>{personName(booking.tutor, 'Unassigned tutor')}</td>
                    <td>{personName(booking.learner, 'Unknown learner')}</td>
                    <td><span className="status-chip">{booking.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No bookings in this range." />}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Lesson rooms</p><h2>Recent lessons</h2></div><span className="muted">{Number(stats.feedbackRecords || 0).toLocaleString()} feedback records</span></div>
        {data?.recentMeetings?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Lesson</th><th>Tutor</th><th>Learner</th><th>State</th></tr></thead>
              <tbody>
                {data.recentMeetings.map((lesson) => (
                  <tr key={lesson.id}>
                    <td>{formatDate(lesson.startAt)}</td>
                    <td><strong>{lesson.topic}</strong><br /><span className="muted">{lesson.durationMinutes} min</span></td>
                    <td>{personName(lesson.tutor, 'Unassigned tutor')}</td>
                    <td>{personName(lesson.learner, lesson.learnerName)}</td>
                    <td><span className="status-chip">{lesson.state}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No lesson rooms in this range." />}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live stream</p><h2>Tutoring activity</h2></div></div>
        {data?.activity?.length ? (
          <div className="event-list">
            {data.activity.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.includes('connection') ? 'auth' : event.event_type?.includes('lesson') ? 'money' : ''}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'app'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No tutoring activity in this range." />}
      </section>
    </div>
  );
}


function Safeguarding({ role }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState('');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`monitor?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  async function copyFamilyLink(lesson) {
    try {
      await navigator.clipboard.writeText(lesson.familyUrl);
      setNotice(`Copied the family link for ${lesson.topic}. Send it to a guardian who lost the email.`);
    } catch (_) {
      setNotice(lesson.familyUrl);
    }
  }

  async function openRoom(lesson) {
    setOpening(lesson.id);
    setNotice('');
    try {
      const link = await api('monitor', {
        method: 'POST',
        body: JSON.stringify({ meetingId: lesson.id }),
      });
      // A new tab keeps the console in place while the lesson plays.
      window.open(link.url, '_blank', 'noopener');
      setNotice(`Opened the observer room for ${lesson.topic}. Your camera and microphone stay off.`);
    } catch (requestError) {
      setNotice(requestError.message);
    } finally {
      setOpening('');
    }
  }

  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const personName = (person, fallback) => person?.name || fallback;
  const lessonRows = (rows) => (
    <div className="table-wrap">
      <table>
        <thead><tr><th>When</th><th>Lesson</th><th>Tutor</th><th>Learner</th><th>State</th><th>Room</th></tr></thead>
        <tbody>
          {rows.map((lesson) => (
            <tr key={lesson.id}>
              <td>{formatDate(lesson.startAt)}</td>
              <td><strong>{lesson.topic}</strong><br /><span className="muted">{lesson.durationMinutes} min</span></td>
              <td>{personName(lesson.tutor, 'Unknown tutor')}</td>
              <td>{personName(lesson.learner, lesson.learnerName)}</td>
              <td><span className="status-chip">{lesson.state}</span></td>
              <td>
                <div className="row-actions">
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => openRoom(lesson)}
                    disabled={opening === lesson.id || !lesson.monitorable}
                  >
                    {opening === lesson.id ? 'Opening…' : 'Monitor lesson'}
                  </button>
                  <button type="button" className="ghost-button small" onClick={() => copyFamilyLink(lesson)}>
                    Copy family link
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 6 · Safeguarding</p>
          <h1>Sit in on a live lesson, and read the recording trail.</h1>
          <p className="muted">
            Every lesson records itself in the Zoom cloud. The observer room opens inside idilewa.com with your camera off and your
            microphone muted, so you can see and hear the lesson without joining it.
          </p>
        </div>
        <label className="range-control">
          <span>Recordings from</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      {data?.observersConfigured === false && (
        <p className="setup-notice">
          <strong>Observer links are not configured.</strong>
          <span>Add ZOOM_OBSERVER_SECRET to the admin console and to idilewa.com, then redeploy both.</span>
        </p>
      )}

      {notice && <p className="muted">{notice}</p>}

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Happening now</p><h2>Live lessons</h2></div>
          <span className="muted">{data?.live?.length || 0} in the room</span>
        </div>
        {data?.live?.length ? lessonRows(data.live) : <Empty text="No lesson is running right now." />}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Next on the calendar</p><h2>Starting soon</h2></div>
        </div>
        {data?.upcoming?.length ? lessonRows(data.upcoming) : <Empty text="No lesson starts in the next few hours." />}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Recording trail</p><h2>Recording notices</h2></div>
          <span className="muted">Arrives automatically from Zoom</span>
        </div>
        {data?.recordings?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Received</th><th>Event</th><th>Lesson</th><th>Learner</th><th>Recording</th></tr></thead>
              <tbody>
                {data.recordings.map((recording) => (
                  <tr key={recording.id}>
                    <td>{formatDate(recording.createdAt)}</td>
                    <td><span className="status-chip">{recording.event}</span></td>
                    <td><strong>{recording.topic}</strong><br /><span className="muted">{recording.durationMinutes ? `${recording.durationMinutes} min` : '—'}</span></td>
                    <td>{recording.learnerName}</td>
                    <td>
                      {recording.shareUrl || recording.playUrl
                        ? <a href={recording.shareUrl || recording.playUrl} target="_blank" rel="noopener noreferrer">Open recording</a>
                        : <span className="muted">Link arrives with the webhook</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="Zoom has not reported a recording in this range." />}
      </section>

      <p className="muted">
        Signed in as {roleLabel(role)}. Observer links are signed for this lesson only and expire after six hours.
      </p>
    </div>
  );
}

function Payments({ role }) {
  const canSeePayments = ['super_admin', 'finance'].includes(role);
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!canSeePayments) return undefined;
    let live = true;
    setLoading(true);
    setError('');
    api(`payments?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days, canSeePayments]);

  if (!canSeePayments) {
    return (
      <div className="page-stack">
        <div className="page-heading"><div><p className="eyebrow">Phase 4 · Payments</p><h1>Financial records are restricted.</h1><p className="muted">Only a Super Admin or Finance admin can view payment and subscription records.</p></div></div>
      </div>
    );
  }
  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const stats = data?.stats || {};
  const revenue = stats.revenueByCurrency || [];
  const paymentName = (parent) => parent?.name || 'Unknown parent';

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 4 · Payments</p>
          <h1>Money in, plans and receipts.</h1>
          <p className="muted">A read-only view of checkout outcomes, subscriptions and receipt delivery. Card details, Stripe identifiers and parent emails stay out of this surface.</p>
        </div>
        <label className="range-control">
          <span>Range</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      <section className="payments-stats" aria-label="Payment statistics">
        <article className="stat-card"><span>Succeeded payments</span><strong>{Number(stats.succeededPayments || 0).toLocaleString()}</strong><small>Paid in range</small></article>
        <article className="stat-card"><span>Pending checkouts</span><strong>{Number(stats.pendingCheckouts || 0).toLocaleString()}</strong><small>Creating or pending</small></article>
        <article className="stat-card"><span>Failed or expired</span><strong>{Number(stats.failedPayments || 0).toLocaleString()}</strong><small>Needs attention</small></article>
        <article className="stat-card"><span>Active subscriptions</span><strong>{Number(stats.activeSubscriptions || 0).toLocaleString()}</strong><small>Active or trialing</small></article>
        <article className="stat-card"><span>Past due</span><strong>{Number(stats.pastDueSubscriptions || 0).toLocaleString()}</strong><small>Payment problems</small></article>
        <article className="stat-card"><span>Receipts to send</span><strong>{Number(stats.receiptsPending || 0).toLocaleString()}</strong><small>Pending or failed</small></article>
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Money collected</p><h2>Revenue by currency</h2></div></div>
          {revenue.length ? (
            <div className="revenue-list">
              {revenue.map((row) => (
                <div className="revenue-row" key={row.currency}>
                  <span className="currency-code">{row.currency.toUpperCase()}</span>
                  <strong>{formatMinorMoney(row.amountMinorUnits, row.currency)}</strong>
                </div>
              ))}
              {stats.revenueSampled && <p className="detail-note">Sampled from the first 1,000 succeeded payments in this range.</p>}
            </div>
          ) : <Empty text="No succeeded payments in this range." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Plan picture</p><h2>Subscriptions</h2></div><span className="muted">{Number(stats.confirmedZoomSessions || 0).toLocaleString()} confirmed Zoom sessions</span></div>
          {data?.subscriptions?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Parent</th><th>Plan</th><th>Status</th><th>Renewal</th></tr></thead>
                <tbody>
                  {data.subscriptions.map((subscription) => (
                    <tr key={subscription.id}>
                      <td>{paymentName(subscription.parent)}</td>
                      <td>{subscription.plan}<br /><span className="muted">{subscription.billingPeriod} · {subscription.currency.toUpperCase()}</span></td>
                      <td><span className="status-chip">{subscription.status}</span></td>
                      <td>{subscription.currentPeriodEnd ? `${subscription.cancelAtPeriodEnd ? 'Ends' : 'Renews'} ${formatDate(subscription.currentPeriodEnd)}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No subscriptions recorded yet." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Checkout ledger</p><h2>Recent payments</h2></div></div>
        {data?.payments?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Parent</th><th>Plan</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>
              <tbody>
                {data.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{formatDate(payment.paidAt || payment.createdAt)}</td>
                    <td>{paymentName(payment.parent)}</td>
                    <td>{payment.plan}<br /><span className="muted">{payment.billingPeriod}</span></td>
                    <td className="mono">{formatMinorMoney(payment.amountMinorUnits, payment.currency)}</td>
                    <td><span className="status-chip">{payment.status}</span></td>
                    <td>{payment.receiptStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No payments in this range." />}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live stream</p><h2>Billing activity</h2></div></div>
        {data?.activity?.length ? (
          <div className="event-list">
            {data.activity.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.startsWith('payment') ? 'money' : 'auth'}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'app'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No billing activity in this range." />}
      </section>
    </div>
  );
}


function Families() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`families?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const stats = data?.stats || {};
  const personName = (person, fallback) => person?.name || fallback;

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 4 · Families</p>
          <h1>Family life, tasks and rewards.</h1>
          <p className="muted">A read-only view of parent-created children, family tasks, rewards and the Family plan. Task descriptions and feedback stay out of this surface.</p>
        </div>
        <label className="range-control">
          <span>Range</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      <section className="families-stats" aria-label="Family statistics">
        <article className="stat-card"><span>Parents</span><strong>{Number(stats.parents || 0).toLocaleString()}</strong><small>Parent profiles</small></article>
        <article className="stat-card"><span>Active children</span><strong>{Number(stats.activeChildren || 0).toLocaleString()}</strong><small>Parent-created children</small></article>
        <article className="stat-card"><span>Tasks created</span><strong>{Number(stats.tasksCreated || 0).toLocaleString()}</strong><small>In range</small></article>
        <article className="stat-card"><span>Tasks completed</span><strong>{Number(stats.tasksCompleted || 0).toLocaleString()}</strong><small>In range</small></article>
        <article className="stat-card"><span>Awaiting approval</span><strong>{Number(stats.tasksAwaiting || 0).toLocaleString()}</strong><small>Submitted tasks</small></article>
        <article className="stat-card"><span>Overdue tasks</span><strong>{Number(stats.tasksOverdue || 0).toLocaleString()}</strong><small>Past due and open</small></article>
        <article className="stat-card"><span>Rewards requested</span><strong>{Number(stats.rewardsRequested || 0).toLocaleString()}</strong><small>In range</small></article>
        <article className="stat-card"><span>Pending rewards</span><strong>{Number(stats.rewardsPending || 0).toLocaleString()}</strong><small>Waiting for a decision</small></article>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Family map</p><h2>Parents and children</h2></div><span className="muted">{Number(stats.familyPlans || 0).toLocaleString()} Family plans</span></div>
        {data?.families?.length ? (
          <div className="family-grid">
            {data.families.map((family, index) => (
              <article className="family-card" key={family.parent?.id || `family-${index}`}>
                <strong>{personName(family.parent, 'Unknown parent')}</strong>
                <div className="child-chips">
                  {family.children.map((child) => (
                    <span className="child-chip" key={child.id}>{child.name}<small>{child.ageGroup?.replace('_', '–') || child.status}</small></span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        ) : <Empty text="No active parent-created children yet." />}
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Task board</p><h2>Family tasks</h2></div></div>
          {data?.tasks?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Created</th><th>Task</th><th>Parent</th><th>Child</th><th>Status</th><th>Points</th></tr></thead>
                <tbody>
                  {data.tasks.map((task) => (
                    <tr key={task.id}>
                      <td>{formatDate(task.createdAt)}</td>
                      <td><strong>{task.title}</strong><br /><span className="muted">{task.language} · {task.ownerRole}</span></td>
                      <td>{personName(task.parent, 'Unknown parent')}</td>
                      <td>{personName(task.child, 'Unknown child')}</td>
                      <td><span className="status-chip">{task.status}</span></td>
                      <td className="mono">{Number(task.points || 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No family tasks in this range." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Reward board</p><h2>Reward requests</h2></div></div>
          {data?.rewards?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Requested</th><th>Reward</th><th>Parent</th><th>Child</th><th>Status</th></tr></thead>
                <tbody>
                  {data.rewards.map((reward) => (
                    <tr key={reward.id}>
                      <td>{formatDate(reward.createdAt)}</td>
                      <td><strong>{reward.name}</strong><br /><span className="muted">{Number(reward.points || 0).toLocaleString()} points</span></td>
                      <td>{personName(reward.parent, 'Unknown parent')}</td>
                      <td>{personName(reward.child, 'Unknown child')}</td>
                      <td><span className="status-chip">{reward.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No reward requests in this range." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Family plan</p><h2>Active subscriptions</h2></div></div>
        {data?.plans?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Parent</th><th>Plan</th><th>Status</th><th>Renewal</th></tr></thead>
              <tbody>
                {data.plans.map((plan) => (
                  <tr key={plan.id}>
                    <td>{personName(plan.parent, 'Unknown parent')}</td>
                    <td>{plan.plan}<br /><span className="muted">{plan.billingPeriod} · {plan.currency.toUpperCase()}</span></td>
                    <td><span className="status-chip">{plan.status}</span></td>
                    <td>{plan.currentPeriodEnd ? formatDate(plan.currentPeriodEnd) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No active Family plans." />}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live stream</p><h2>Family activity</h2></div></div>
        {data?.activity?.length ? (
          <div className="event-list">
            {data.activity.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.includes('reward') ? 'money' : 'auth'}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'app'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No family activity in this range." />}
      </section>
    </div>
  );
}


function AiVoice() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api(`ai-voice?days=${days}`)
      .then((payload) => { if (live) setData(payload); })
      .catch((requestError) => { if (live) setError(requestError.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  if (error) return <SetupNotice error={error} />;
  if (!data && loading) return <div className="loading-grid"><span /><span /><span /><span /></div>;

  const stats = data?.stats || {};
  const languages = data?.languages || [];
  const maxLanguage = Math.max(1, ...languages.map((item) => item.count));

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Phase 4 · AI & Voice</p>
          <h1>Practice, pronunciation and the knowledge queue.</h1>
          <p className="muted">A read-only view of AI conversations, voice checks and the language knowledge review queue. Message bodies, transcripts and recordings stay out of this surface.</p>
        </div>
        <label className="range-control">
          <span>Range</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {RANGE_OPTIONS.map((range) => <option key={range.days} value={range.days}>{range.label}</option>)}
          </select>
        </label>
      </div>

      <section className="ai-voice-stats" aria-label="AI and voice statistics">
        <article className="stat-card"><span>AI conversations</span><strong>{Number(stats.aiConversations || 0).toLocaleString()}</strong><small>Updated in range</small></article>
        <article className="stat-card"><span>AI messages</span><strong>{Number(stats.aiMessages || 0).toLocaleString()}</strong><small>Created in range</small></article>
        <article className="stat-card"><span>Voice attempts</span><strong>{Number(stats.voiceAttempts || 0).toLocaleString()}</strong><small>Pronunciation checks</small></article>
        <article className="stat-card"><span>Voice awards</span><strong>{Number(stats.voiceAwards || 0).toLocaleString()}</strong><small>XP awards</small></article>
        <article className="stat-card"><span>Average voice score</span><strong>{stats.averageVoiceScore == null ? '—' : `${Math.round(stats.averageVoiceScore)}%`}</strong><small>{stats.voiceSampled ? 'Sampled score' : 'From recent checks'}</small></article>
        <article className="stat-card"><span>Knowledge pending</span><strong>{Number(stats.knowledgePending || 0).toLocaleString()}</strong><small>Review queue</small></article>
        <article className="stat-card"><span>Knowledge approved</span><strong>{Number(stats.knowledgeApproved || 0).toLocaleString()}</strong><small>Ready to use</small></article>
        <article className="stat-card"><span>Knowledge rejected</span><strong>{Number(stats.knowledgeRejected || 0).toLocaleString()}</strong><small>Not used</small></article>
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Language mix</p><h2>What is being practised</h2></div></div>
          {languages.length ? (
            <div className="learning-bars">
              {languages.map((language) => (
                <div className="language-row" key={language.code}>
                  <div><strong>{language.label}</strong><span>{language.count.toLocaleString()}</span></div>
                  <div className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(4, (language.count / maxLanguage) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <Empty text="No language activity in this range yet." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Review queue</p><h2>Language knowledge</h2></div><span className="muted">{Number(stats.knowledgePending || 0).toLocaleString()} pending</span></div>
          {data?.reviewQueue?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Created</th><th>Title</th><th>Language</th><th>Category</th><th>Status</th></tr></thead>
                <tbody>
                  {data.reviewQueue.map((item) => (
                    <tr key={item.id}>
                      <td>{formatDate(item.createdAt)}</td>
                      <td><strong>{item.title}</strong></td>
                      <td>{item.language}</td>
                      <td>{item.category}</td>
                      <td><span className="status-chip">{item.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No language knowledge waiting for review." />}
        </section>
      </div>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">AI practice</p><h2>Recent conversations</h2></div></div>
          {data?.recentAi?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Updated</th><th>Learner</th><th>Language</th></tr></thead>
                <tbody>
                  {data.recentAi.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.updatedAt)}</td>
                      <td>{row.learner?.name || 'Unknown learner'}</td>
                      <td>{row.language}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No AI conversations in this range." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Voice checks</p><h2>Recent pronunciation attempts</h2></div></div>
          {data?.recentVoice?.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>Learner</th><th>Language</th><th>Score</th><th>Pitch</th></tr></thead>
                <tbody>
                  {data.recentVoice.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt)}</td>
                      <td>{row.learner?.name || 'Unknown learner'}</td>
                      <td>{row.language}</td>
                      <td className="mono">{row.score == null ? '—' : `${Math.round(row.score)}%`}</td>
                      <td className="mono">{row.pitchHz == null ? '—' : `${Math.round(row.pitchHz)} Hz`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No voice checks in this range." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">XP ledger</p><h2>Recent voice awards</h2></div></div>
        {data?.recentXp?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Awarded</th><th>Learner</th><th>Language</th><th>Points</th><th>Overall</th></tr></thead>
              <tbody>
                {data.recentXp.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDate(row.awardedAt)}</td>
                    <td>{row.learner?.name || 'Unknown learner'}</td>
                    <td>{row.language}</td>
                    <td className="mono">{Number(row.points || 0).toLocaleString()}</td>
                    <td className="mono">{row.overall == null ? '—' : `${Math.round(row.overall)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No voice XP awards in this range." />}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live stream</p><h2>AI and voice activity</h2></div></div>
        {data?.activity?.length ? (
          <div className="event-list">
            {data.activity.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.includes('voice') ? 'money' : 'auth'}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'app'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No AI or voice activity in this range." />}
      </section>
    </div>
  );
}


function Security({ onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api('security').then((payload) => { if (live) setData(payload); }).catch((requestError) => { if (live) setError(requestError.message); });
    return () => { live = false; };
  }, []);
  if (error) return <SetupNotice error={error} />;
  if (!data) return <div className="loading-grid"><span /><span /><span /><span /></div>;
  const stats = data.stats || {};
  const policy = data.policy || {};
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Phase 5 · Security & Audit</p><h1>Who has the keys.</h1><p className="muted">Admin accounts, sessions, sign-in failures and privileged actions from the last 24 hours. Passwords, session tokens and IP addresses stay out of this surface.</p></div>
        <button className="ghost-button" type="button" onClick={() => onNavigate('audit')}>Full audit trail →</button>
      </div>
      <section className="security-stats" aria-label="Security statistics">
        <article className="stat-card"><span>Active admins</span><strong>{Number(stats.activeAdmins || 0).toLocaleString()}</strong><small>Allowlisted</small></article>
        <article className="stat-card"><span>Suspended</span><strong>{Number(stats.suspendedAdmins || 0).toLocaleString()}</strong><small>Access removed</small></article>
        <article className="stat-card"><span>MFA flagged</span><strong>{Number(stats.mfaRequired || 0).toLocaleString()}</strong><small>Enrolment required</small></article>
        <article className="stat-card"><span>Active sessions</span><strong>{Number(stats.activeSessions || 0).toLocaleString()}</strong><small>Signed in now</small></article>
        <article className="stat-card"><span>Sign-in failures</span><strong>{Number(stats.loginFailures || 0).toLocaleString()}</strong><small>Last 24 hours</small></article>
        <article className="stat-card"><span>Admin actions</span><strong>{Number(stats.adminActions || 0).toLocaleString()}</strong><small>Last 24 hours</small></article>
      </section>
      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Access control</p><h2>Admin accounts</h2></div><span className="muted">{Number(stats.revokedSessions || 0).toLocaleString()} revoked sessions</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>MFA</th><th>Last seen</th></tr></thead>
              <tbody>
                {data.admins.map((admin) => (
                  <tr key={admin.userId}>
                    <td><strong>{admin.displayName || admin.email}</strong><br /><span className="muted">{admin.email}</span></td>
                    <td><span className={`role-pill role-${admin.role}`}>{roleLabel(admin.role)}</span></td>
                    <td>{admin.status}</td>
                    <td>{admin.mfaRequired ? 'Flagged' : '—'}</td>
                    <td>{admin.lastSeenAt ? formatDate(admin.lastSeenAt) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Session policy</p><h2>Current controls</h2></div></div>
          <div className="policy-list">
            <div><span>Session cookie</span><strong>{policy.sessionCookie || '—'}</strong></div>
            <div><span>Session length</span><strong>{policy.sessionTtlHours || '—'} hours</strong></div>
            <div><span>Login window</span><strong>{policy.loginWindowMinutes || '—'} min · {policy.loginMaxFailures || '—'} failures</strong></div>
            <div><span>Sensitive roles</span><strong>{(policy.sensitiveRoles || []).map((role) => roleLabel(role)).join(', ') || '—'}</strong></div>
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Privileged actions</p><h2>Recent admin audit</h2></div><span className="muted">{Number(stats.loginSuccesses || 0).toLocaleString()} successful sign-ins in 24h</span></div>
        {data.recentAudit?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Resource</th></tr></thead>
              <tbody>
                {data.recentAudit.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDate(row.created_at)}</td>
                    <td>{row.admin_email}</td>
                    <td><span className="event-name">{row.action}</span></td>
                    <td>{row.resource_type || '—'}{row.resource_id ? ` · ${row.resource_id}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No admin actions recorded yet." />}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Security stream</p><h2>Sign-in and action events</h2></div></div>
        {data.securityEvents?.length ? (
          <div className="event-list">
            {data.securityEvents.map((event) => (
              <article className="event-row" key={event.id}>
                <span className={`event-dot ${event.event_type?.includes('failed') ? 'money' : 'auth'}`} />
                <div><strong>{event.event_type}</strong><small>{event.actor_role || 'system'} · {formatDate(event.occurred_at)}</small></div>
                <span className="event-source">{event.source || 'server'}</span>
              </article>
            ))}
          </div>
        ) : <Empty text="No security events in the last 24 hours." />}
      </section>
    </div>
  );
}

function SystemHealth() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api('system').then((payload) => { if (live) setData(payload); }).catch((requestError) => { if (live) setError(requestError.message); });
    return () => { live = false; };
  }, []);
  if (error) return <SetupNotice error={error} />;
  if (!data) return <div className="loading-grid"><span /><span /><span /><span /></div>;
  const stats = data.stats || {};
  const checks = data.checks || {};
  const checkRows = [
    ['Database', checks.database],
    ['Supabase auth', checks.auth],
    ['Session secret', checks.sessionSecret],
    ['Audit salt', checks.auditSalt],
    ['Admin origin', checks.adminOrigin],
  ];
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Phase 5 · System health</p><h1>The line is up.</h1><p className="muted">Configuration checks, activity throughput, webhook processing and system events. Raw secrets and request metadata never reach this screen.</p></div>
        <span className={`env-chip ${stats.systemErrors24h ? 'danger' : ''}`}>{stats.systemErrors24h ? 'Attention needed' : 'Nominal'}</span>
      </div>
      <section className="system-stats" aria-label="System statistics">
        <article className="stat-card"><span>Activity 24h</span><strong>{Number(stats.activity24h || 0).toLocaleString()}</strong><small>Events received</small></article>
        <article className="stat-card"><span>Activity 7d</span><strong>{Number(stats.activity7d || 0).toLocaleString()}</strong><small>Rolling week</small></article>
        <article className="stat-card"><span>System events</span><strong>{Number(stats.systemEvents24h || 0).toLocaleString()}</strong><small>Last 24 hours</small></article>
        <article className="stat-card"><span>Errors</span><strong>{Number(stats.systemErrors24h || 0).toLocaleString()}</strong><small>Error or critical</small></article>
        <article className="stat-card"><span>Admin actions</span><strong>{Number(stats.audit24h || 0).toLocaleString()}</strong><small>Audited in 24h</small></article>
        <article className="stat-card"><span>Active sessions</span><strong>{Number(stats.activeAdminSessions || 0).toLocaleString()}</strong><small>Admin sessions</small></article>
        <article className="stat-card"><span>Billing webhooks</span><strong>{Number(stats.billingWebhooks24h || 0).toLocaleString()}</strong><small>Processed in 24h</small></article>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Configuration</p><h2>Service checks</h2></div><span className="muted">Database answered in {Number(checks.database?.latencyMs || 0).toLocaleString()} ms</span></div>
        <div className="check-grid">
          {checkRows.map(([label, check]) => (
            <article className="check-card" key={label}>
              <span className={`check-dot ${check?.ok ? 'ok' : 'bad'}`} />
              <div><strong>{label}</strong><small>{check?.configured ? 'Configured' : 'Missing'}{check?.value ? ` · ${check.value}` : ''}</small></div>
            </article>
          ))}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Event log</p><h2>Recent system events</h2></div><span className="muted">{checks.environment || '—'}</span></div>
        {data.systemEvents?.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Severity</th><th>Source</th><th>Event</th><th>Message</th></tr></thead>
              <tbody>
                {data.systemEvents.map((event) => (
                  <tr key={event.id}>
                    <td>{formatDate(event.occurredAt)}</td>
                    <td><span className={`status-chip ${event.severity === 'error' || event.severity === 'critical' ? 'danger' : ''}`}>{event.severity}</span></td>
                    <td>{event.source}</td>
                    <td>{event.eventType}</td>
                    <td>{event.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No system events recorded yet." />}
      </section>
    </div>
  );
}

function Settings() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api('settings').then((payload) => { if (live) setData(payload); }).catch((requestError) => { if (live) setError(requestError.message); });
    return () => { live = false; };
  }, []);
  if (error) return <SetupNotice error={error} />;
  if (!data) return <div className="loading-grid"><span /><span /><span /><span /></div>;
  const stats = data.stats || {};
  const policy = data.policy || {};
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Phase 5 · Settings</p><h1>Roles, access and policy.</h1><p className="muted">Read-only in this build. Admin roles, session policy and environment readiness are shown here; no credential value is ever returned.</p></div>
        <span className="env-chip">Read-only</span>
      </div>
      <section className="settings-stats" aria-label="Settings statistics">
        <article className="stat-card"><span>Active admins</span><strong>{Number(stats.activeAdmins || 0).toLocaleString()}</strong><small>Allowlisted</small></article>
        <article className="stat-card"><span>Suspended</span><strong>{Number(stats.suspendedAdmins || 0).toLocaleString()}</strong><small>No access</small></article>
        <article className="stat-card"><span>MFA flagged</span><strong>{Number(stats.mfaRequired || 0).toLocaleString()}</strong><small>Per-admin flag</small></article>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Access model</p><h2>Role matrix</h2></div></div>
        <div className="role-matrix">
          {data.roles.map((role) => (
            <article className="role-card" key={role.role}>
              <strong>{role.label}</strong>
              <span className={`role-pill role-${role.role}`}>{role.role}</span>
              <ul>{role.access.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>
      <div className="split-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Policy</p><h2>Session and sign-in</h2></div></div>
          <div className="policy-list">
            <div><span>Session cookie</span><strong>{policy.sessionCookie || '—'}</strong></div>
            <div><span>Cookie flags</span><strong>{policy.cookieFlags || '—'}</strong></div>
            <div><span>Session length</span><strong>{policy.sessionTtlHours || '—'} hours</strong></div>
            <div><span>Login throttle</span><strong>{policy.loginWindowMinutes || '—'} min · {policy.loginMaxFailures || '—'} failures</strong></div>
            <div><span>MFA</span><strong>{policy.mfaEnforcement || '—'}</strong></div>
            <div><span>Sensitive roles</span><strong>{(policy.sensitiveRoles || []).map((role) => roleLabel(role)).join(', ') || '—'}</strong></div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Environment</p><h2>Readiness</h2></div></div>
          <div className="policy-list">
            {Object.entries(data.environment || {}).map(([key, value]) => (
              <div key={key}><span>{key}</span><strong>{typeof value === 'object' ? (value.configured ? 'Configured' : 'Missing') : String(value)}</strong></div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Allowlist</p><h2>Admin accounts</h2></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>MFA</th><th>Last seen</th></tr></thead>
            <tbody>
              {data.admins.map((admin) => (
                <tr key={admin.userId}>
                  <td><strong>{admin.displayName || admin.email}</strong><br /><span className="muted">{admin.email}</span></td>
                  <td><span className={`role-pill role-${admin.role}`}>{roleLabel(admin.role)}</span></td>
                  <td>{admin.status}</td>
                  <td>{admin.mfaRequired ? 'Flagged' : '—'}</td>
                  <td>{admin.lastSeenAt ? formatDate(admin.lastSeenAt) : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


function Admins() {
  const [admins, setAdmins] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('admins').then((payload) => setAdmins(payload.admins || [])).catch((requestError) => setError(requestError.message));
  }, []);
  if (error) return <SetupNotice error={error} />;
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Access control</p><h1>Admin roles</h1><p className="muted">Only a Super Admin can see the full allowlist.</p></div>
      </div>
      <section className="panel">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>Last seen</th></tr></thead>
            <tbody>
              {admins.map((admin) => (
                <tr key={admin.user_id}>
                  <td><strong>{admin.display_name || admin.email}</strong><br /><span className="muted">{admin.email}</span></td>
                  <td><span className={`role-pill role-${admin.role}`}>{roleLabel(admin.role)}</span></td>
                  <td>{admin.status}</td>
                  <td>{formatDate(admin.last_seen_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Audit() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('audit').then((payload) => setRows(payload.audit || [])).catch((requestError) => setError(requestError.message));
  }, []);
  if (error) return <SetupNotice error={error} />;
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Who did what</p><h1>Admin audit trail</h1><p className="muted">Append-only. Every admin view and action is recorded.</p></div>
      </div>
      <section className="panel">
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Resource</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatDate(row.created_at)}</td>
                  <td>{row.admin_email}</td>
                  <td><span className="event-name">{row.action}</span></td>
                  <td>{row.resource_type || '—'}{row.resource_id ? ` · ${row.resource_id}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty text="No admin actions recorded yet." />}
      </section>
    </div>
  );
}

function Placeholder({ item }) {
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div><p className="eyebrow">Phase {item.phase}</p><h1>{item.label}</h1><p className="muted">{item.note} arrives in the next build phase.</p></div>
      </div>
      <section className="placeholder-panel">
        <span className="placeholder-orbit" />
        <h2>Foundation first.</h2>
        <p>The isolated domain, admin login, roles, event schema and audit trail are live now. This surface will read from that same event stream.</p>
      </section>
    </div>
  );
}

function Empty({ text }) {
  return <div className="empty-state"><span className="empty-dot" /><p>{text}</p></div>;
}

function Shell({ admin, onLogout }) {
  const [active, setActive] = useState('overview');
  const navItems = NAV.filter((entry) => (!entry.financeOnly || ['super_admin', 'finance'].includes(admin.role))
    && (!entry.roles || entry.roles.includes(admin.role)));
  const item = navItems.find((entry) => entry.id === active) || navItems[0];
  const page = active === 'overview'
    ? <Overview onNavigate={setActive} />
    : active === 'activity'
      ? <Activity />
      : active === 'broadcast'
        ? <Broadcast />
      : active === 'people'
        ? <People />
        : active === 'learning'
          ? <Learning />
          : active === 'tutoring'
            ? <Tutoring />
            : active === 'safeguarding'
              ? <Safeguarding role={admin.role} />
            : active === 'payments'
              ? <Payments role={admin.role} />
              : active === 'families'
                ? <Families />
                : active === 'ai'
                  ? <AiVoice />
                  : active === 'security'
                    ? <Security onNavigate={setActive} />
                    : active === 'system'
                      ? <SystemHealth />
                      : active === 'settings'
                        ? <Settings />
                        : active === 'admins'
        ? <Admins />
        : active === 'audit'
          ? <Audit />
          : <Placeholder item={item} />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small">Ì</div>
          <div><strong>Idilewa</strong><span>Admin console</span></div>
        </div>
        <div className="workspace-pill"><span className="live-dot" /> Production workspace</div>
        <nav aria-label="Admin sections">
          {navItems.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`nav-item ${active === entry.id ? 'active' : ''}`}
              onClick={() => setActive(entry.id)}
            >
              <Icon name={entry.id} />
              <span><strong>{entry.label}</strong><small>{entry.note}</small></span>
              {entry.phase && <em>P{entry.phase}</em>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {admin.role === 'super_admin' && (
            <button type="button" className={`nav-item ${active === 'admins' ? 'active' : ''}`} onClick={() => setActive('admins')}>
              <Icon name="people" /><span><strong>Admin users</strong><small>Roles and access</small></span>
            </button>
          )}
          {['super_admin', 'auditor'].includes(admin.role) && (
            <button type="button" className={`nav-item ${active === 'audit' ? 'active' : ''}`} onClick={() => setActive('audit')}>
              <Icon name="security" /><span><strong>Audit trail</strong><small>Append-only</small></span>
            </button>
          )}
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="crumb"><span>Admin</span><span>/</span><strong>{item.label}</strong></div>
          <div className="topbar-actions">
            <span className="env-chip">Private</span>
            <span className="role-pill">{roleLabel(admin.role)}</span>
            <span className="avatar" aria-hidden="true">{(admin.displayName || admin.email || 'A').slice(0, 1).toUpperCase()}</span>
            <button type="button" className="ghost-button small" onClick={onLogout}>Sign out</button>
          </div>
        </header>
        <main className="content">{page}</main>
      </div>
    </div>
  );
}

function App() {
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(true);
  const [startupError, setStartupError] = useState('');

  useEffect(() => {
    api('auth/session')
      .then((payload) => setAdmin(payload.admin))
      .catch((error) => {
        if (error.status !== 401) setStartupError(error.message);
      })
      .finally(() => setChecking(false));
  }, []);

  async function logout() {
    await api('auth/logout', { method: 'POST' }).catch(() => {});
    setAdmin(null);
  }

  if (checking) {
    return <main className="splash"><div className="brand-mark">Ì</div><p>Opening the admin console…</p></main>;
  }
  if (!admin) {
    return startupError ? <main className="splash"><div className="setup-notice"><strong>The admin console is not reachable.</strong><span>{startupError}</span></div></main> : <Login onLogin={setAdmin} />;
  }
  return <Shell admin={admin} onLogout={logout} />;
}

createRoot(document.getElementById('root')).render(<App />);
