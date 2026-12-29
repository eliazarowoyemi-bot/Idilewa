# Deployment — idilewa.com on Vercel

Reference state as of the last deployment. Keep this file in sync when DNS or the
Vercel project changes.

**Last production deploy: 2026-12-27** (`main` at `a45147c`). The live build serves
`/assets/index-B-sxigOS.js`, `/assets/index-xNKCRcti.css` and
`/assets/styles-B4En8yrc.css`; the live `lesson-room` asset is
`/assets/lesson-room-DoXQ9ZM7.js`. Local builds can print different JavaScript
hashes than the Vercel build; trust the live page links.

## Hosting facts

| Item | Value |
| :--- | :--- |
| Production host | Vercel |
| Vercel team | `idilewa1` (`team_jzWxJAvAEblhtwFiugbn6pYA`) |
| Vercel project | `idilewa` (`prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7`) |
| Production aliases | `https://idilewa.com`, `https://www.idilewa.com`, `https://idilewa.vercel.app` |
| Source repository | https://github.com/eliazarowoyemi-bot/Idilewa (`main`) |
| DNS host | 123-reg / `ns0.phase8.net`, `ns1.phase8.net`, `ns2.phase8.net` |
| Canonical origin | `https://idilewa.com` (apex); `www` redirects here |

## Current status (verified 2026-11-16)

| Host | Vercel status | Live behaviour |
| :--- | :--- | :--- |
| `idilewa.com` | ✔ Valid Configuration — verified for project `idilewa` | `200` on every route |
| `www.idilewa.com` | ⚠ Verification Required | `307` → `https://idilewa.com/...`, then `200` |
| `idilewa.vercel.app` | ✔ Valid Configuration | `200` |

`vercel domains verify idilewa.com` answers:

```
Success! Valid Configuration: idilewa.com is configured (A record) and verified for project idilewa
```

## Step 1 — Clear the `www` verification badge (only remaining task)

`vercel domains verify www.idilewa.com` reports `Verification Needed for idilewa`
/ `Not accessible under idilewa1` and asks for one DNS record:

| Host | Type | Value |
| :--- | :--- | :--- |
| `_vercel` | `TXT` | `vc-domain-verify=www.idilewa.com,d5cfe3c0646b78ad4810` |

Keep the existing apex row (`vc-domain-verify=idilewa.com,722f42c870be84a523c3`):
TXT allows several values at one name. Enter the new value verbatim — no
`https://`, no `://`, no quotes, no trailing slash. Delete the old malformed
`vc-domain-verify=://idilewa.com,...` row if it is still present.

Then press **Refresh** on the `www.idilewa.com` row in **Settings → Domains**, or
run:

```bash
vercel domains verify www.idilewa.com
```

If Vercel prints a different token on a later attempt, use the newest value — the
expected one is always echoed in `Last attempt: ... missing required TXT Record
"..."`. The badge is cosmetic today because `www` already redirects to the apex,
but it leaves the domain only partially attached.

## DNS records at 123-reg

| Host | Type | Value | Notes |
| :--- | :--- | :--- | :--- |
| `@` | `A` | `216.198.79.1` | Vercel anycast address — `✔ Valid Configuration` |
| `www` | `CNAME` | `d46bc70b0c0880ee.vercel-dns-017.com` | Resolves through Vercel and `307`s to the apex. Leave as-is unless Vercel prints a new target. |
| `_vercel` | `TXT` | `vc-domain-verify=idilewa.com,722f42c870be84a523c3` | Apex ownership — verified; removable once `www` verifies. |
| `_vercel` | `TXT` | `vc-domain-verify=www.idilewa.com,d5cfe3c0646b78ad4810` | Pending — see Step 1. |

## Do not re-add an apex → www redirect

`vercel.json` must **not** redirect `idilewa.com` to `www.idilewa.com`. Vercel's
domain settings already send `www` → apex with a `307`, so an app-level
apex → `www` rule produces an infinite redirect loop on every non-root path:

```
https://idilewa.com/pricing  → 308 → https://www.idilewa.com/pricing
                             → 307 → https://idilewa.com/pricing  → …
```

That state made every deep link fail with `ERR_TOO_MANY_REDIRECTS` while `/`
still returned `200`, which hid the bug during spot checks. To make `www`
canonical instead, first set `www.idilewa.com` as the primary domain in
**Settings → Domains**; never add the redirect rule on its own.

## Deploy

```bash
npm install
npm run build                # local sanity check
npx vercel --prod --yes      # build and promote on Vercel
```

`.vercel/` is gitignored; `vercel link --yes --project idilewa` recreates the
local link on a fresh clone. `.vercelignore` excludes `.env*`, so builds use the
Vercel project environment variables rather than your local `.env`.

The Vercel Hobby plan permits at most 12 Serverless Functions per deployment.
API routes are grouped by area under `api/[area]/[...path].js` to keep this
project within that limit. Check the function count with `vercel build` before
adding new API entrypoints; exceeding the limit prevents deployment.

The browser bundle reads Supabase config through `envPrefix` in `vite.config.js`
(`VITE_SUPABASE_URL` → `SUPABASE_URL` → `SUPABASE_PUBLIC_URL` →
`NEXT_PUBLIC_SUPABASE_URL`, plus the matching anon keys). Production supplies
`SUPABASE_URL` and `SUPABASE_ANON_KEY`, which is why client auth works without
`VITE_*` variables.

## Private educator profiles and images

Tutor profile edits are stored on the signed-in educator's `public.profiles` row.
Tutor avatars and cover photos are stored in the private `tutor-profile-media`
Supabase Storage bucket under `<auth-user-id>/avatar/` or
`<auth-user-id>/background/`; the app displays short-lived signed URLs. The
bucket policies restrict reads, uploads, and deletes to the matching educator.
Apply the migration before deploying code that reads these columns:

```powershell
npx --yes supabase@latest migration list --project-ref jimiykxrjetomvpeoaeu
npx --yes supabase@latest db push --dry-run --project-ref jimiykxrjetomvpeoaeu
npx --yes supabase@latest db push --project-ref jimiykxrjetomvpeoaeu
```

Confirm the target is the production project `jimiykxrjetomvpeoaeu` and the
private-profile migration is the only pending migration before applying it.

## Lesson room screen sharing and relay

The lesson room at `/lesson-room?room=<meeting-id>` lets the tutor and the child
share their screens so each sees the worksheet or the other's work while they talk.

- **Who may share:** everyone holding the room link — the tutor and the child
  alike. Each person has their own video sender, so both can share at the same
  time. `/api/dashboard/lesson-room` checks the `Authorization: Bearer <token>`
  header and answers `isHost`, `isTutor` and `isLearner`; the tutor's id itself
  never leaves the server. The tutor's control says **Share screen with child**,
  the child's says **Share screen with tutor**.
- **Asking the child to present:** the tutor's banner has **Ask child to share**.
  The child gets a banner that names the tutor, with **Share screen** and
  **Not now**; the room never turns a child's share on by itself.
- **Who may watch:** anyone holding the room link. The shared screen becomes the
  full-width tile with the faces underneath, and a strip says who is presenting.
  On a phone, a shared screen also owns the big tile, including your own.
- **Camera controls for both people:** stop/start video and, when the device
  reports a second lens, **Switch camera**. Both controls are painted for the
  tutor and the learner alike.
- **Browser support:** Chrome, Edge, Firefox and Safari on macOS support
  `getDisplayMedia`. When a browser has no screen capture (iOS Safari, most
  phone browsers), the same share control opens the rear camera instead, so a
  phone or tablet can still show a page of work. The room says so in a toast.
  With neither capture method, the control stays named, and a tap explains why.
- **Host recognition:** `/api/dashboard/lesson-room` answers `isHost`,
  `isTutor` and `isLearner` from the signed-in token (the owner's id never
  leaves the server). A signed-in tutor who did not create the lesson is told
  they can still share.
- **Live camera tiles:** initials are the fallback only. A tile with a live video
  track hides `.tile-avatar`, so the picture is never covered in the room. The
  pre-join preview and the live room now use the same camera track.
- **Camera off is fine:** the screen plays even when the camera is off, and
  stopping the share hands the video sender back to the camera when one is live,
  or to the person's initials when it is not. A stopped share never forces a
  camera on.

### TURN relay

A lesson only connects peer to peer when both networks allow it. Behind a
school firewall or mobile carrier NAT it needs a relay, so the room reads one
from the environment:

| Variable | Example | Notes |
| :--- | :--- | :--- |
| `VITE_TURN_URL` | `stun:stun.relay.metered.ca:80,turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:80?transport=tcp,turn:global.relay.metered.ca:443,turns:global.relay.metered.ca:443?transport=tcp` | Commas, spaces or newlines all separate entries. Anything that is not `stun:`, `stuns:`, `turn:` or `turns:` is dropped and repeats collapse. |
| `VITE_TURN_USERNAME` | Metered dashboard username | Applies to the `turn:`/`turns:` entries. |
| `VITE_TURN_CREDENTIAL` | Metered dashboard credential | Same. |

The `VITE_` prefix means Vite inlines all three at **build** time, so they must
exist as Vercel environment variables as well as in the local `.env` file
(gitignored; `.env.example` documents the shape with placeholders). They are set
for Production, Preview and Development with `upsert`:

```bash
curl -X POST "https://api.vercel.com/v10/projects/$VERCEL_PROJECT_ID/env?teamId=$VERCEL_TEAM_ID&upsert=true" \
  -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" \
  -d '{"key":"VITE_TURN_URL","value":"<list>","type":"encrypted","target":["production","preview","development"]}'
```

A browser cannot open a relay without the credential, so these values are
public in the client bundle by design — treat them like a publishable key, not a
server secret. Moving to Metered's ephemeral-credential endpoint later would
keep them off the client; the room code needs no change for that.

Confirm the relay reached a build: the deployed `lesson-room-*.js` should
contain all five URLs and the username.

```bash
curl -s https://idilewa.com/lesson-room | grep -oE '/assets/lesson-room-[A-Za-z0-9_-]+\.js'
curl -s https://idilewa.com/assets/lesson-room-<hash>.js | grep -c "global.relay.metered.ca"
```

Check the host answer without a browser (replace `<token>` with a tutor's
access token, `<id>` with a real meeting id):

```powershell
curl.exe -s "https://idilewa.com/api/dashboard/lesson-room?room=<id>"
curl.exe -s -H "Authorization: Bearer <token>" "https://idilewa.com/api/dashboard/lesson-room?room=<id>"
```

Expected: `"isHost":false` without a token, `"isHost":true` for the tutor who
created that meeting, and no `educator_id` in either reply.

## Flashcard pronunciation check (live 2026-12-27)

The stage flashcard **Record** button no longer marks a card correct on its own.
It records a short clip and sends it to `POST /api/plotweaver/transcriptions`
through `src/voiceClient.js` (`transcribeSpeech`), then compares the transcript
with the lesson word before the card can be passed.

- **Matching:** `src/pronunciationCheck.js` (`normalizeSpokenText`,
  `spokenMatchesTarget`) strips case, punctuation, tone marks, underdots and
  Hausa hooked letters, requires every expected word in order, and allows at most
  two extra heard words. An empty or wrong transcript fails.
- **Pass:** the card shows "Correct! You said …" and enables **Got It · Check**;
  XP is given only on pass.
- **Fail:** wrong or rubbish speech uses the existing wrong-answer flow (heart
  loss, wrong drawer, **Try again**) and says "Not quite. You said …".
- **Service error or no audio:** asks the child to record again. It never says
  correct and never passes the card.
- **Limit:** the check compares the words the speech model heard, not exact tone
  or pitch.

Verified live on 2026-12-27: the production bundle
`/assets/index-BBVEflwH.js` contains the pronunciation check and the
"Not quite. You said …" retry copy, `/assets/index-BkPjxmhp.css` contains the
`is-pass` and `is-fail` status colours, `/api/plotweaver/status` reports
`transcription: true`, and the diagnostics probe verdict is `"code":"ok"`. A
real microphone recording and a live Plotweaver transcript were not tested, and
no one viewed the updated card in a browser.

## Tutor marketplace and child dashboard (live 2026-12-27)

- **Tutor marketplace** (`5e79360`): the two blue tick explanation paragraphs
  near the verification badge are removed. The line "Are You A Tutor? See How To
  Become A Verified Tutor." and its link stay. `tests/liveTutors.test.js`
  asserts that the removed text is absent and the link is present.
- **Child dashboard mobile layout** (`1a2ea75`): a block at the end of
  `styles.css`, scoped to `body[data-page="profile"] .child-workspace`, overrides
  the `dashboardSkin.css` topbar grid so the header stays on one row (menu,
  brand, bell and avatar). Stat cards run icon, label and number in one
  horizontal card up to 980px. The page heading stacks and the "Find a tutor"
  button goes full width below 760px. Small-screen tweaks apply at 380px.
- The same deploy merges `main` up to `8ff211d` (pronunciation assessment
  engine and speech XP ledger).

Verified on 2026-12-27 after the deploy: the live `/learner-portal.html` links
`/assets/styles-B4En8yrc.css`, which contains the child dashboard overrides,
and the live `/tutors` page has the removed blue tick text gone with the
"See How To Become A Verified Tutor" link still in place. The child dashboard
layout was checked earlier only with a local mock page at 320, 390 and 768px
(no sideways scroll, header 65px tall, 76px stat cards). A real signed-in child
session was not viewed in a browser.

## Verify

```powershell
vercel domains verify idilewa.com
vercel domains verify www.idilewa.com
nslookup -type=TXT _vercel.idilewa.com 8.8.8.8

foreach ($p in '/', '/pricing', '/login', '/creative-studio') {
  curl.exe -s -o NUL -L --max-redirs 4 -w '%{http_code} hops=%{num_redirects}\n' "https://idilewa.com$p"
  curl.exe -s -o NUL -L --max-redirs 4 -w '%{http_code} hops=%{num_redirects}\n' "https://www.idilewa.com$p"
}
```

Expected: both `verify` commands report `Valid Configuration`, and every route
returns `200` with `hops=0` on the apex and `hops=1` on `www`. A `hops=4`, or
`curl: (47) Maximum (4) redirects followed`, means the redirect loop above has
come back.

A `404` whose body reads `The deployment could not be found on Vercel.
DEPLOYMENT_NOT_FOUND` means the hostname reached Vercel but is not attached to
the project.

## Parent-managed child profiles and subscriptions

The pricing, payment, and child-signup pages require the database migration
`supabase/migrations/20261119000000_parent_managed_children_billing.sql`.
Apply and verify this migration in the intended Supabase project before
deploying the matching application build. It creates parent-owned profiles,
consent records, subscription/payment history, RLS policies, and the atomic
consent and profile-limit functions used by the server.

The live checkout must not be enabled until all of these are configured
securely in Vercel Production:

| Variable | Purpose |
| :--- | :--- |
| `STRIPE_SECRET_KEY` | Server-side Stripe API access (`sk_test_…` for sandbox first; use a live key only after sandbox verification). |
| `STRIPE_WEBHOOK_SECRET` | Signature verification for Stripe events delivered to `/api/payments/webhook`. |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Public Stripe.js key used by the browser Payment Element (`pk_test_…` in development). The server also accepts `STRIPE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` at run time through `GET /api/payments/config`, so a key added after a build is picked up on the next page load. |
| `IDILEWA_BREVO` | Brevo REST API key (`api-key` header on `https://api.brevo.com/v3/smtp/email`) for all transactional email; required when email API modules start. |
| `EMAIL_TEST_SECRET` | Optional. Header value for `POST /api/guardian/email-test`, the test that proves a real message sends. |
| `BREVO_SENDER_EMAIL` | Sender email address verified in Brevo. |
| `BREVO_SENDER_NAME` | Optional sender display name; defaults to `Idilewa`. |
| `ZOOM_ACCOUNT_ID` | Zoom Server-to-Server OAuth account ID. |
| `ZOOM_CLIENT_ID` | Zoom Server-to-Server OAuth client ID. |
| `ZOOM_CLIENT_SECRET` | Zoom Server-to-Server OAuth client secret. |
| `APP_BASE_URL` | Must remain `https://idilewa.com` so consent and checkout return links use the canonical host. |
| `IDILEWA_BANK_NAME`, `IDILEWA_BANK_ACCOUNT_NAME`, `IDILEWA_BANK_ACCOUNT_NUMBER` | Public bank details for the manual Bank Transfer tab. The tab shows a support message until all three are set. |
| `IDILEWA_BANK_SORT_CODE`, `IDILEWA_BANK_ROUTING_NUMBER`, `IDILEWA_BANK_IBAN`, `IDILEWA_BANK_SWIFT`, `IDILEWA_BANK_CURRENCY`, `IDILEWA_BANK_INSTRUCTIONS` | Optional extra bank details and the bank account currency shown on the Bank Transfer tab. |

The payment API validates all six Zoom, Brevo, and Stripe server secrets at
startup; the publishable key is public and is not one of those secrets.
Apply `supabase/migrations/20261202100000_zoom_session_bookings.sql` followed by
`supabase/migrations/20261202130000_usd_embedded_checkout.sql`, followed by
`supabase/migrations/20261226140000_checkout_currencies.sql`, before enabling
the updated checkout (`npx supabase db push` after linking the Supabase
project). The currency migration allows every currency the pricing catalogue can
charge in the payment and subscription tables; without it, GBP/EUR/JPY/CAD/AUD
checkouts fail before Stripe is called. The migration preserves existing NGN payment history and active NGN
subscriptions while new Premium ($49/month, $490/year) and Family
($29/month, $290/year) subscriptions use USD. Prices are configured server-side
with inline Stripe `price_data`; no `STRIPE_PRICE_*` environment variables or
Dashboard Price IDs are required.

The booking flow reserves one linked, consent-verified
learner and one 60-minute slot; tutor availability is Monday–Friday 2–8 PM and
Saturday–Sunday 9 AM–8 PM in `Africa/Lagos`, with 24 hours’ notice. Parents see
available times in their browser timezone. A slot stays reserved while its
Stripe checkout is open and becomes confirmed after successful payment. The
embedded Payment Element allows card, US bank account, and Link, subject to
Stripe account, currency, customer-country, and payment-method eligibility.
Asynchronous bank payments do not activate the subscription or schedule Zoom
until Stripe confirms the payment; the reserved session is held for up to
seven days while the bank payment settles.

Plans show in US dollars, British pounds, euros, Japanese yen, Canadian dollars,
Australian dollars and Nigerian naira. Stripe charges the selected currency,
except naira: Stripe cannot charge NGN, so a naira price is charged in USD at
the matching USD price and the payment page says so before payment.

Set `VITE_STRIPE_PUBLISHABLE_KEY` in local and Vercel environments. Keep
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` server-side; never add a `VITE_`
prefix to either secret. Do not copy secret values into `.env.example`.

For Google sign-in locally, enable Google under Supabase Auth → Providers and
add these callback URLs under **Authentication → URL Configuration → Redirect
URLs**:

```text
http://localhost:3000/auth-callback.html
http://localhost:5173/auth-callback.html
```

The first is used by `vercel dev`; the second is used by `npm run dev`. Keep the
production Site URL set to `https://idilewa.com` and allow
`https://idilewa.com/auth-callback.html` as well.

Google's account chooser shows the OAuth consent screen's **App name**, not
Idilewa's page title. If that field is blank, Google shows the redirect host
(`jimiykxrjetomvpeoaeu.supabase.co`). Set the app name to `Idilewa` in the
Google Cloud project that owns the OAuth client; see
[`docs/google-oauth-branding.md`](docs/google-oauth-branding.md). Verify it with
`npm run check:google-branding`.

For local Stripe CLI testing, start
`vercel dev`, then run:

```powershell
stripe listen --forward-to localhost:3000/api/payments/webhook
```

Set the temporary `whsec_...` secret printed by Stripe CLI as the local
`STRIPE_WEBHOOK_SECRET` and restart `vercel dev`. Trigger a signed fixture with:

```powershell
stripe trigger checkout.session.completed
```

This verifies signed delivery, but a full receipt test must use a checkout
created by the app in Stripe test mode so the event correlates with an existing
payment record.

Configure the Stripe webhook for
`checkout.session.completed`,
`checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`,
`checkout.session.expired`,
`customer.subscription.updated`,
`customer.subscription.deleted`,
`invoice.paid`, and `invoice.payment_failed`. Use the webhook
signing secret generated for that endpoint. Do not paste credentials into
source files, chat, or commits; add them through the Vercel environment UI or
the secret-safe `vercel env add` workflow below.

Before switching to live Stripe credentials, verify in Stripe test mode that a
parent can start checkout, complete payment, see the server-verified result and
history, and schedule cancellation; verify separately that a child profile
is active as soon as it is created, becomes inactive when the guardian deletes
it and active again when they restore it. Confirm that email delivery works. Stripe
availability for the chosen account and USD pricing must also be confirmed in
that sandbox. Do not deploy this billing build to production until the
migration and all required provider settings are ready.

## Server env vars (Vercel Production)

Verified 2026-11-16 with `npx vercel env ls production --scope idilewa1`.
`POSTGRES_*`, `SUPABASE_*` and `NEXT_PUBLIC_SUPABASE_*` were already present;
these application variables were added on top of them (all stored **Encrypted**,
marked sensitive so `vercel env pull` will not print them back):

| Variable | Value / source | Unblocks |
| :--- | :--- | :--- |
| `APP_BASE_URL` | `https://idilewa.com` | `getProductionOrigin()` no longer throws `503 Guardian approval is not configured yet` |
| `GUARDIAN_TOKEN_SECRET` | 32-byte random hex, generated once and kept in local `.env` | Signing guardian-consent and educator-invite links |
| `PLOTWEAVER_API_KEY` | `pw_dev_…` from local `.env` | `/api/plotweaver/*` — voices, transcription, translation |

Still missing — each needs a real credential, there is **no safe default**:

| Variable | Effect while missing |
| :--- | :--- |
| `GEMINI_API_KEY` (or `GOOGLE_AI_API_KEY`) | `POST /api/ai/conversation` and `/api/ai/knowledge` answer `503 Live AI chat is not configured. Add GEMINI_API_KEY to the deployment environment.` |
| `IDILEWA_BREVO`, `BREVO_SENDER_EMAIL` | Email API modules fail fast with a configuration error; configure both in Vercel Production. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Required in Vercel Production; the webhook fails fast if either is missing, and embedded checkout, verification, renewals, and cancellation are unavailable. |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Required by the browser Payment Element; use the Stripe publishable key, never a secret key. |
| `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN` | `GET /api/code/languages` returns `503` |
| Plotweaver translations/speech entitlement | `GET /api/translate` still lists languages (the upstream list is public), but `POST /api/translate` and the Plotweaver speech/transcription endpoints answer `503 … not enabled for the configured account …` until those services are enabled for the key |
| `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET`, `CANVA_REDIRECT_URI` | Canva Connect stays disabled |

Deliberately **not** uploaded:

| Name | Why |
| :--- | :--- |
| `ZOO_API_KEY` | Local Continue/MCP credential (`.continue/mcpServers/new-mcp-server.yaml`). No application code reads it — it is not an `idilewa` runtime variable. |
| `GITHUB_TOKEN`, `VERCEL_TOKEN` | Local CLI tokens; never project environment variables |
| `AI_RATE_LIMIT_HMAC_KEY` | Optional — `src/server/aiConversationHandler.js` falls back to `SUPABASE_SERVICE_ROLE_KEY` |

Rotate or add a value with:

```bash
npx vercel env add <NAME> production --scope idilewa1 --force --value '<value>' --sensitive
```

Then redeploy: **environment changes do not reach an existing deployment**, so a
new production build is required before the API sees them.

## Voice studio — Plotweaver

`PLOTWEAVER_API_KEY` carries the native African-language voices (Adérónkẹ́ for
Yorùbá, `storm-v1`). Plotweaver briefly returned `403 access_expired` on every
**POST** while the account's access period had ended. That is resolved: the key
now answers live on speech and translation (see the verified check below).
Their trial is 100 minutes over 7 days, one trial per company; plans start at
US$49/month, and their dashboard states the access period is "set by
PlotWeaver", so renewal is a conversation with them, not a toggle.

The fallback stays in place. If Plotweaver refuses again (no key, expired
access, outage), lesson audio becomes the Gemini backup voice, whose Yorùbá
tones are an approximation. Two guards exist so nobody mistakes the backup for
the studio voice:

- every playing status line names the voice and, for Yorùbá, says the tones are
  approximate (`voiceProviderNote`);
- `GET /api/plotweaver/diagnostics?probe=1` returns a `verdict` that names the
  reason in one sentence (for example `access_expired`, with `renewUrl`).

Check the whole voice chain in one command. It exits 0 only when the studio
voice answered, so it works as a gate before telling parents the native voice is
back:

```powershell
npm run voice:check
```

```console
OK    status             studio key: true
OK    diagnostics        verdict: ok — Plotweaver answered every studio call.
OK    voices (yo)        aderonke, abiola, ayomide, folake
OK    speech (yo)        plotweaver, audio/wav
OK    translate (en→yo)  plotweaver — Ẹ kú àárọ̀
```

Or ask the diagnostics endpoint directly (it refuses other origins):

```powershell
curl.exe -s "https://idilewa.com/api/plotweaver/diagnostics?probe=1"
```

Expected today: `"verdict":{"code":"ok"}`.

If Plotweaver refuses again or issues a new key, update the value and redeploy —
no code change is needed:

```powershell
vercel env rm PLOTWEAVER_API_KEY production
vercel env add PLOTWEAVER_API_KEY production
vercel --prod
curl.exe -s "https://idilewa.com/api/plotweaver/diagnostics?probe=1"
```

Expected: `"verdict":{"code":"ok"}` and `POST /api/plotweaver/speech`
answering `audio/wav` with `x-voice-provider: plotweaver`.

Do not remove the backup — a silent lesson is worse than an approximate one. If
the backup answers while Plotweaver is refused, do not promise parents a native
voice on that page.

## AI provider — Gemini

`/api/ai/conversation` and `/api/ai/knowledge` are Gemini-only. `resolveAiProvider()`
in `src/server/aiConversation.js` returns `gemini` when `AI_PROVIDER` is unset or
set to `gemini`, and rejects every other value with
`503 The configured AI provider is not supported by this deployment. Use gemini.`
The retired `ollama` value is rejected the same way, so nothing can fall back to a
local model host. `getAiProviderConfig()` returns the Gemini configuration (REST,
`src/server/geminiProvider.js`) and fails with `503 Live AI chat is not
configured. Add GEMINI_API_KEY to the deployment environment.` when no key is set.

```bash
npx vercel env add AI_PROVIDER production --scope idilewa1 --value gemini --sensitive
npx vercel env add GEMINI_API_KEY production --scope idilewa1 --sensitive   # paste key
npx vercel env add GEMINI_MODEL production --scope idilewa1 --value gemini-3-flash-preview --sensitive
npx vercel env add GEMINI_FALLBACK_MODELS production --scope idilewa1 --value gemini-flash-lite-latest,gemini-3.5-flash --sensitive
npx vercel env ls production --scope idilewa1
npx vercel --prod --yes --scope idilewa1
```

`GEMINI_MODEL` is optional and defaults to `gemini-3-flash-preview` in code. When
a model answers `404 no longer available`, `500`, or `503 UNAVAILABLE`, the
provider walks the ordered `GEMINI_FALLBACK_MODELS` chain (default
`gemini-flash-lite-latest,gemini-3.5-flash`) before surfacing an error, so a
single retired or overloaded SKU cannot take chat down again.

Verify:

```powershell
curl.exe -s -o NUL -w '%{http_code}\n' -X POST https://idilewa.com/api/ai/conversation `
  -H 'Content-Type: application/json' -d '{\"language\":\"yo\",\"message\":\"Báwo ni?\"}'
```

`200` means Gemini answered; `503` with *"rejected this deployment's
credentials"* means the key is invalid (`400 API_KEY_INVALID` from Google);
`503` saying *Live AI chat is not configured* means no Gemini key reached the
function.

**Outstanding (2026-11-16):** the key currently in local `.env`
(`AQ.Ab8RN6…`) is rejected by Google with `API_KEY_INVALID` for both the
`x-goog-api-key` header and the `?key=` query parameter. A valid key from
<https://aistudio.google.com/apikey> must be uploaded before chat can serve
live traffic; until then the endpoint keeps returning the *not configured* /
*rejected this deployment's credentials* `503`.

**Resolved (verified 2026-12-26):** the Vercel production `PLOTWEAVER_API_KEY` (length 50, fingerprint `83e6588cb1`, read through `GET /api/plotweaver/diagnostics?probe=1`) now answers live. The diagnostics verdict is `"code":"ok"`: `GET /v1/languages`, `GET /v1/voices`, `POST /v1/translations` and `POST /v1/speech` all answer `200`. A real live call to `POST https://idilewa.com/api/plotweaver/speech` returned `HTTP 200` with `x-voice-provider: plotweaver` (audio/wav), and translation answered `Ẹ kú àárọ̀` from `storm-mt-2.0`. The earlier `403 access_expired` refusal came from the account's ended access period in Plotweaver, not from the wiring; Plotweaver has now activated the access period, so no new key and no redeploy were needed.

**Earlier note (checked 2026-12-16, since resolved):** the stored `PLOTWEAVER_API_KEY` is valid —
`GET /api/plotweaver/languages` and `GET /api/plotweaver/voices` answer `200` —
but `POST /speech`, `/translations` and `/transcriptions` answer `403` with
`{"detail":{"code":"access_expired","message":"Your access period has ended.
Contact PlotWeaver to continue."}}`. A request with no key answers
`401 Not authenticated` and a wrong key answers `401 Invalid API key`, so the
key itself is fine: **the paid access period on that Plotweaver account had
ended**. Plotweaver has since activated the access period, so the studio answers
again (see the verified note above).

The backup voice does not depend on Plotweaver. Its speech models were also
stale: `gemini-2.5-flash-preview-tts` and `gemini-2.0-flash-preview-tts` now
answer `404`, so `gemini-3.8-flash-tts` leads that chain, and the text chain
reuses the verified `GEMINI_FALLBACK_MODELS` list instead of the retired
`gemini-2.5-flash` / `gemini-2.0-flash` names.

To see this from the deployment instead of guessing, open
`/api/plotweaver/diagnostics` on the site (same-origin only). It reports which
environment variable supplied the key (name and a SHA-256 prefix, never the
value), the backup voice configuration, and every exact upstream address. Add
`?probe=1` to call each address live and read the status and body each one
returns:

```
https://idilewa.com/api/plotweaver/diagnostics?probe=1
```

The same addresses are listed in `GET /api/plotweaver/status` under `urls`, and
every failure reply now carries `url`, `provider` and, when both providers
refused, a `backup` object.

## SEO files

`public/robots.txt` and `public/sitemap.xml` are copied into the static build.
`vercel.json` sets `cleanUrls: true`, so `/about.html` answers `308` → `/about`;
both files therefore advertise clean URLs only (never `<page>.html`). The
Development Center and Moral Champions are published at `/code` and
`/milestones`; keep both rewrites and sitemap entries in sync. When a new public
page is added at the repo root as `<name>.html`, add
`https://idilewa.com/<name>` to the sitemap and re-run the route sweep.

