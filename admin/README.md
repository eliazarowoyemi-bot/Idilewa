# Idilewa Admin Console

Private operations console for Idilewa. This is intentionally **not** part of the idilewa.com build.

## Phase 1 scope

- Separate Vite/React application and separate Vercel project.
- Server-side admin authentication against Supabase Auth.
- Allowlisted `admin_users` roles: `super_admin`, `operations`, `finance`, `safeguarding`, `auditor`.
- Opaque server-side sessions in `admin_sessions`; the browser only receives an HttpOnly signed cookie.
- Append-only `activity_events`, `system_events` and `admin_audit_log`.
- Login/logout, role guard, overview counts, activity feed, admin list and audit list APIs.
- No public link, route or JavaScript in the idilewa.com build.

TOTP enrolment and the remaining dashboards belong to the later phases. `mfa_required` is present in the schema so Phase 5 can enforce it without another migration.

## Phase 3 scope: People

- A read-only People directory for learners, parents, tutors and institutions.
- Server-side search by name (and by email for sensitive roles), role tabs and bounded pagination.
- A person record with the guardian, parent, children, tutor connections, plan, recent payments, lessons and activity.
- Email addresses are visible only to `super_admin`, `operations` and `safeguarding`; other roles receive a masked address. Payment history is visible to `super_admin` and `finance`.
- Every list and person view is written to `admin_audit_log`.

## Phase 4 scope: Learning

- A read-only Learning overview for the selected 24-hour, 7-day, 30-day or 90-day window.
- Completed lessons, active learners, voice checks, XP awards and AI conversations.
- Language mix, top learners by points, recent completions, recent pronunciation scores and recent AI conversations.
- Transcripts, recordings and AI message bodies are deliberately excluded from this surface.
- `GET /api/learning?days=7` writes `admin.view` with resource type `learning`.

## Phase 4 scope: Tutoring & Zoom

- A read-only view of tutor connections, bookings, lesson rooms and outcomes for the selected 24-hour, 7-day, 30-day or 90-day window.
- Upcoming and completed lessons, live rooms, tutor count, pending connections, confirmed bookings and Zoom session counts.
- Meeting passwords, Zoom start/join links, family emails and lesson feedback text are deliberately excluded.
- `GET /api/tutoring?days=7` writes `admin.view` with resource type `tutoring`.

## Phase 4 scope: Payments

- A read-only, finance-only payment overview for the selected 24-hour, 7-day, 30-day or 90-day window.
- Succeeded payments, pending checkouts, failed or expired checkouts, active subscriptions, past-due subscriptions and receipt delivery.
- Revenue is grouped by currency; the admin UI formats each currency without summing unlike currencies.
- Card details, Stripe identifiers, checkout session ids, parent emails and payment-method data are deliberately excluded.
- `GET /api/payments?days=30` is limited to `super_admin` and `finance`, and writes `admin.view` with resource type `payments`.

## Phase 4 scope: Families

- A read-only view of parents, parent-created children, family tasks, rewards and Family plans for the selected window.
- Tasks, completed tasks, awaiting approval, overdue tasks, reward requests, pending rewards and active Family plans.
- Task descriptions, feedback, child bios, learning interests, guardian emails and family emails are deliberately excluded.
- `GET /api/families?days=7` writes `admin.view` with resource type `families`.

## Phase 4 scope: AI & Voice

- A read-only view of AI conversations, voice checks, voice XP awards and the language knowledge review queue for the selected window.
- Conversation and message counts, language mix, recent AI practice, pronunciation scores, pitch and XP.
- Message bodies, conversation titles, voice transcripts, recordings and family emails are deliberately excluded.
- `GET /api/ai-voice?days=7` writes `admin.view` with resource type `ai_voice`.

## Phase 5 scope: Security & Audit

- A read-only security posture for `super_admin` and `auditor`: admin accounts, sessions, sign-in failures, privileged actions and the 24-hour security stream.
- Session policy, MFA flags and sensitive-role notes.
- Passwords, session tokens, IP hashes and request metadata are deliberately excluded.
- `GET /api/security` writes `admin.view` with resource type `security`.

## Phase 5 scope: System health

- A read-only health surface for `super_admin`, `operations` and `auditor`.
- Configuration checks, activity throughput, admin audit volume, active sessions, billing webhook processing and system events.
- System messages are redacted before they leave the server; event metadata is never returned.
- `GET /api/system` writes `admin.view` with resource type `system_health`.

## Phase 5 scope: Settings

- A read-only, Super Admin-only settings surface.
- Role matrix, session policy, MFA flag, sensitive roles, admin allowlist and environment readiness.
- Only booleans and public values are returned; credential values never leave the server.
- `GET /api/settings` writes `admin.view` with resource type `settings`.

## Deployment

1. Apply `supabase/migrations/20261229130000_admin_console_foundation.sql`.
2. Create a **separate** Vercel project with root directory `admin`.
3. Attach `admin.idilewa.com` to that project. Do not add it to the public site's navigation.
4. Add these environment variables to the admin project only:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
ADMIN_SESSION_SECRET
ADMIN_AUDIT_SALT
ADMIN_ORIGIN=https://admin.idilewa.com
```

5. Create the first Super Admin once:

```bash
cd admin
SUPABASE_URL=... \
SUPABASE_SERVICE_ROLE_KEY=... \
ADMIN_EMAIL=admin@idilewa.com \
ADMIN_PASSWORD='temporary-strong-password' \
ADMIN_NAME='Idilewa Owner' \
node scripts/bootstrap-admin.mjs
```

The password is not written to the repository. Change it after first sign-in.

6. Build:

```bash
npm install
npm run build
```

7. Confirm the deploy, do not assume it. `admin/vercel.json` has no `/api/*` rewrite; the
   catch-all `api/[...path].js` serves every route, `/api/health` included. Check the live
   bundle by name: `curl -s https://admin.idilewa.com/assets/$(curl -s https://admin.idilewa.com/ | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1) | grep -c 'Monitor lesson'`
   must print a number above zero once the Safeguarding screen has shipped. A zero means the
   project is still serving an older build, whatever the dashboard badge says.

## API

| Route | Access | Purpose |
|---|---|---|
| `GET /api/health` | public | Configuration health, no secrets |
| `POST /api/auth/login` | allowlisted admin | Sign in and create a server session |
| `GET /api/auth/session` | signed cookie | Current admin |
| `POST /api/auth/logout` | signed cookie | Revoke the session |
| `GET /api/overview` | any active admin | Phase 1 counts and recent events |
| `GET /api/events` | any active admin | Activity stream |
| `GET /api/people` | any active admin | Searchable people directory; email is masked for non-sensitive roles |
| `GET /api/people/:id` | any active admin | Person record with relationships, plan, lessons and activity |
| `GET /api/learning` | any active admin | Learning overview for the selected range |
| `GET /api/tutoring` | any active admin | Tutoring and Zoom overview for the selected range |
| `GET /api/payments` | Super Admin or Finance | Payment and subscription overview for the selected range |
| `GET /api/families` | any active admin | Family tasks, rewards and plan overview for the selected range |
| `GET /api/ai-voice` | any active admin | AI and Voice overview for the selected range |
| `GET /api/security` | Super Admin or Auditor | Security posture and privileged actions |
| `GET /api/system` | Super Admin, Operations or Auditor | Configuration, throughput and system events |
| `GET /api/settings` | Super Admin | Read-only roles, policy and environment |
| `GET /api/admins` | Super Admin | Admin allowlist |
| `GET /api/audit` | Super Admin or Auditor | Append-only admin audit trail |
| `GET /api/monitor` | Super Admin, Operations, Safeguarding or Auditor | Live lessons, observer links and recording notices |
| `POST /api/monitor` | Super Admin, Operations, Safeguarding or Auditor | Mint a signed observer link for one lesson |

Every admin view/action is written to `admin_audit_log`. `activity_events`, `system_events` and `admin_audit_log` reject UPDATE and DELETE at the database level.

## Safeguarding (Phase 6)

- The Safeguarding screen lists lessons from the last 1, 7, 30 or 90 days with their state, whether
  the safeguarding email left the server, a signed observer link and the family's own room link.
- "Monitor lesson" posts to `/api/monitor` and opens `https://idilewa.com/lesson-room?room=<id>&watch=<token>`
  in a new tab. The token is an HMAC over the room and a label, signed with `ZOOM_OBSERVER_SECRET`, valid
  for six hours and for that one lesson. Nothing else about the room is in the link.
- `ZOOM_OBSERVER_SECRET` must be the same 32+ character value in the admin project and in the public
  project, or the lesson room refuses the observer.
- The observer joins with their camera off and their microphone muted, and the room hides Zoom's video
  control from them. Their signature is participant-only, so the browser cannot promote them to host.
- "Copy family link" copies the plain `/lesson-room?room=<id>` the guardian already received, for support
  to resend when the email was lost.
- The recording trail lists Zoom's `recording.*` webhooks with a link to the cloud recording.
- The screen is read-only apart from minting an observer link, and every view writes `admin.view` with
  resource type `safeguarding`.

## Isolation

- This folder is not referenced by the root Vite input list.
- The public site has no `/admin` route or link.
- `admin/vercel.json` sends `X-Robots-Tag: noindex, nofollow, noarchive` and `robots.txt` disallows everything.
- The public build must never contain `SUPABASE_SERVICE_ROLE_KEY`.

## Later phases

Phase 2 instruments sign-in/out, dashboard views, learning, Zoom and payment events.
Phase 3 adds the People, Learner, Parent and Tutor surfaces (read-only).
Phase 4 adds Learning, Zoom, Payments, Families, AI and Voice.
Phase 5 adds the read-only Security & Audit, System health and Settings surfaces. TOTP enforcement, retention and exports remain a separate security change.
