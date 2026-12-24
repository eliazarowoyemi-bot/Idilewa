# Agent access — GitHub, Vercel and Supabase

What an OpenHands agent needs to write code here, ship it, and read or change
data. Keep this file in sync when a token is renamed or rotated.

**No secret value belongs in this file, in a commit, or in chat.** Only names,
scopes and the commands that prove each one still works.

## Where the credentials live

OpenHands → **Settings → Secrets**. Each entry is injected into the agent's
sandbox as an environment variable, so a command that mentions the name receives
the value automatically and the value is masked in the output.

| Secret | Provider | Grant | What it unlocks |
| :--- | :--- | :--- | :--- |
| `GITHUB_OPENHANDS_TOKEN` | GitHub | classic PAT, scopes `repo` + `workflow` (add `admin:org` only for org settings) | branch, commit, push, open PRs, squash-merge, read Actions logs |
| `GITHUB_TOKEN` | GitHub | broker token, read-only, short-lived | reading issues, PRs and files; `403` on push |
| `VERCEL_OPENHANDS_TOKEN` | Vercel | team token scoped to `idilewa1` | read deployments, logs and env var names |
| `VERCEL_PROTECTION_BYPASS` | Vercel | protection bypass secret, optional | opening a protected preview URL in a browser |
| `SUPABASE_ACCESS_TOKEN` | Supabase | account access token | Management API: run SQL, read project config and migrations |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | Supabase | `service_role` / secret key | full CRUD on every table — see the data rules below |

## GitHub

Create at **Settings → Developer settings → Personal access tokens → Tokens
(classic)**, expiry 90 days–1 year, scopes `repo` and `workflow`. The OAuth
`GITHUB_TOKEN` in this workspace has no scopes and cannot push, so writes use the
PAT.

A fresh clone must also point git at the PAT, because the credential broker in
`~/.gitconfig` answers with the read-only token:

```bash
git config --local --add credential.helper ""
git config --local --add credential.helper '!f() { test "$1" = get || return 0; echo username=x-access-token; echo "password=${GITHUB_OPENHANDS_TOKEN}"; }; f'
```

## Vercel

Create at **Account Settings → Tokens**, scoped to team `idilewa1`
(`team_jzWxJAvAEblhtwFiugbn6pYA`), project `idilewa`
(`prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7`).

The token reads deploys; it does not deploy. **`main` is the deploy button** — a
merge builds production and points `idilewa.com` at it. Preview URLs sit behind
Deployment Protection, so browser testing needs the bypass secret from
**Project → Settings → Deployment Protection → Protection Bypass for
Automation**. See `DEPLOYMENT.md` for the hosting facts.

## Supabase

`SUPABASE_ACCESS_TOKEN` comes from **Account → Access Tokens**. The
`service_role` key (or the newer secret key) comes from **Project → Settings →
API**, alongside the project URL and the anon key.

**The service-role key bypasses RLS.** It is the only credential here that can
destroy data, so:

- it stays in server code (`api/`, `src/server/`), never in a page bundle and
  never behind a `VITE_` prefix;
- the anon key is the only one allowed in the browser;
- RLS remains the data boundary — `node scripts/audit-public-data.mjs` must
  print PASS before any deploy that touches the schema;
- destructive admin work runs as a reviewable SQL statement, not a silent script.

## Verify all three

```bash
GH_TOKEN="$GITHUB_OPENHANDS_TOKEN" gh auth status
curl -s -H "Authorization: Bearer $VERCEL_OPENHANDS_TOKEN" \
  "https://api.vercel.com/v6/deployments?projectId=prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7&teamId=team_jzWxJAvAEblhtwFiugbn6pYA&limit=1"
curl -s -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/jimiykxrjetomvpeoaeu"
```

A JSON answer with `state` and `url` means Vercel is reachable; a project object
means Supabase is reachable; `gh auth status` naming the account means pushes
will work. `403` from `gh` means the wrong token; `401` from either API means the
secret needs rotating.

## Working agreements

- Squash-only merges; `main` is production. Never push to `main` directly.
- Confirm a deploy through the deployments API, not the pull-request check —
  the `Vercel – idilewa` preview check is red for an infrastructure reason.
- Never echo a secret, and never ask for a new one when a rotation will do.
  Rotating means: generate at the provider, overwrite the secret in OpenHands,
  delete the old token.
