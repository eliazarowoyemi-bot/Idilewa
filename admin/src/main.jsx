import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const NAV = [
  { id: 'overview', label: 'Overview', note: 'Live operations' },
  { id: 'activity', label: 'Activity', note: 'Every event' },
  { id: 'people', label: 'People', note: 'Learners, parents, tutors', phase: 3 },
  { id: 'learning', label: 'Learning', note: 'Progress and practice', phase: 4 },
  { id: 'tutoring', label: 'Tutoring & Zoom', note: 'Lessons and meetings', phase: 4 },
  { id: 'payments', label: 'Payments', note: 'Checkout and plans', phase: 4 },
  { id: 'families', label: 'Families', note: 'Tasks and rewards', phase: 4 },
  { id: 'ai', label: 'AI & Voice', note: 'Providers and usage', phase: 4 },
  { id: 'security', label: 'Security & Audit', note: 'Admin trail', phase: 5 },
  { id: 'system', label: 'System health', note: 'Webhooks and jobs', phase: 5 },
  { id: 'settings', label: 'Settings', note: 'Roles and access', phase: 5 },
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
  })[role] || role || 'Unknown';
}

function Icon({ name }) {
  const paths = {
    overview: 'M4 13h6V4H4v9Zm10 7h6V11h-6v9ZM4 20h6v-3H4v3Zm10-13h6V4h-6v3Z',
    activity: 'M3 12h4l2-7 4 14 2-7h6',
    people: 'M16 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 4 18.5V20m6-9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7-1a3 3 0 0 0 0-6',
    learning: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Zm0 0V3m4 5h8m-8 4h6',
    tutoring: 'M4 6h16v10H4V6Zm5 14h6m-3-4v4M8 10h8',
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
  const item = NAV.find((entry) => entry.id === active) || NAV[0];
  const page = active === 'overview'
    ? <Overview onNavigate={setActive} />
    : active === 'activity'
      ? <Activity />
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
          {NAV.map((entry) => (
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
          <button type="button" className={`nav-item ${active === 'admins' ? 'active' : ''}`} onClick={() => setActive('admins')}>
            <Icon name="people" /><span><strong>Admin users</strong><small>Roles and access</small></span>
          </button>
          <button type="button" className={`nav-item ${active === 'audit' ? 'active' : ''}`} onClick={() => setActive('audit')}>
            <Icon name="security" /><span><strong>Audit trail</strong><small>Append-only</small></span>
          </button>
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
