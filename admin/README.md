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

TOTP enrolment and the full dashboards belong to the later phases. `mfa_required` is present in the schema so Phase 5 can enforce it without another migration.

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

## API

| Route | Access | Purpose |
|---|---|---|
| `GET /api/health` | public | Configuration health, no secrets |
| `POST /api/auth/login` | allowlisted admin | Sign in and create a server session |
| `GET /api/auth/session` | signed cookie | Current admin |
| `POST /api/auth/logout` | signed cookie | Revoke the session |
| `GET /api/overview` | any active admin | Phase 1 counts and recent events |
| `GET /api/events` | any active admin | Activity stream |
| `GET /api/admins` | Super Admin | Admin allowlist |
| `GET /api/audit` | Super Admin or Auditor | Append-only admin audit trail |

Every admin view/action is written to `admin_audit_log`. `activity_events`, `system_events` and `admin_audit_log` reject UPDATE and DELETE at the database level.

## Isolation

- This folder is not referenced by the root Vite input list.
- The public site has no `/admin` route or link.
- `admin/vercel.json` sends `X-Robots-Tag: noindex, nofollow, noarchive` and `robots.txt` disallows everything.
- The public build must never contain `SUPABASE_SERVICE_ROLE_KEY`.

## Later phases

Phase 2 instruments sign-in/out, dashboard views, learning, Zoom and payment events.
Phase 3 adds the People, Learner, Parent and Tutor surfaces.
Phase 4 adds Learning, Zoom, Payments, Families, AI and Voice.
Phase 5 turns on TOTP, retention, exports and the full security review.
