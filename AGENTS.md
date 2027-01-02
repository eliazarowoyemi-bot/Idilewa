# Idilewa Design Rulebook (AGENTS.md)

All future changes must follow these rules. The design system lives in `design-system.css` and `styles.css`.

## Color Architecture (60-30-10)

- Surfaces (60%): page canvas `#FAFAF9`, elevated cards `#FFFFFF`, inset wells `#F3F4F6`.
- Typography and borders (30%): primary ink `#0F172A`, secondary copy `#475569`, hairline borders `1px solid rgba(15, 23, 42, 0.08)`. Never use pure `#000000`.
- Brand accent (10%): primary `--id-forest` `#1b4332`, secondary `--id-clay` `#b08968`. No loud neon colors on non-interactive badges.

## Tokens

- Radius: major cards `16px`-`20px`, nested `12px`, controls `12px`-`9999px` pills.
- Shadows: ambient `0 1px 2px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.03)`.
- Spacing: cards `20px` mobile / `24px` desktop. Sections generous vertical rhythm.
- Typography: headings letter-spacing `-0.02em`; body line-height `1.5`; numbers use `tabular-nums`.
- Touch targets: buttons and inputs minimum `44px`-`48px` height. Input font size at least `16px`.

## UI Polish Layer

- `src/ui-polish.css` is linked last on all 56 pages and owns the shared primitives: scroll, focus, form controls, tap targets, cards, header and the drawer. It is the one place a site-wide visual fix belongs.
- It only hardens primitives, never page layout. A page's own stylesheet keeps its structure; the polish layer makes its controls usable.
- Rules it enforces: text inputs at 16px (iOS does not zoom on focus), 44px minimum tap targets, 20px radios and checkboxes, one visible `:focus-visible` ring, `overflow-x: clip` so no page scrolls sideways, `scroll-behavior: smooth` with `scroll-padding-top` under the header, and `prefers-reduced-motion` opt-out.
- Dense chrome opts out with `[data-compact]` or `.ide-explorer-sidebar`; do not add another exemption without a reason.
- `tests/uiPolish.test.js` holds these invariants. If a change needs an exception, change the test in the same commit and say why.
- Avoid `!important` in shared sheets. `styles/readable-text.css` once used `max(12px, 0.8em)`, which multiplied the nav font-size and inflated the brand tagline to 24px. Sizes that must not scale use `rem`.

## Components

- Buttons: Primary, Secondary, Ghost, Destructive. Active press `scale(0.98)`. Transitions `150ms cubic-bezier(0.2, 0, 0, 1)`. Loading spinners lock width.
- Page-scoped controls: `styles/site-footer.css` ships a global `.btn` / `.primary` rule that loads after each standalone page's inline styles, so a page that reuses those names is repainted (white label on a transparent ghost). Prefix page classes instead (`tv-btn`, `mk-btn`, `is-primary`); `tests/standalonePageStyles.test.js` enforces it.
- Inputs: `46px`-`48px` height, `12px` radius, focus ring `2px` primary/20.
- Cards: `1px` hairline border, soft multi-layer shadow, `16px`/`20px` radius, no heavy shadows.
- Icons: single library, stroke `1.75px`-`2px`, `16px` in buttons, `20px` in nav.
- Badges: subtle, muted, never overpower CTAs.
- Header menus: the dropdown is a `<nav>` inside `.site-header`, so header-nav rules that trim links or set grid placement must exclude it (`nav:not(.pricing-menu)`) or the panel collapses and its links vanish. `tests/pricingMenuLayout.test.js` enforces it.

## Motion

- Easing `cubic-bezier(0.22, 1, 0.36, 1)`. Spring for popovers. Respect `prefers-reduced-motion`.
- The `route-enter` reveal belongs to a route change only. `app.js` compares `outgoingPage` with `page` before adding it, so a dashboard refresh, a live meeting poll or a loading-state redraw never replays the entrance and shakes the page.

## Mobile

- No horizontal scroll at `375px`/`390px`. `-webkit-tap-highlight-color: transparent`. Respect `env(safe-area-inset-bottom)`.

## Accessibility

- WCAG AA contrast. Visible `:focus-visible` rings. Dark ink on light accents.

## Microcopy

- Warm, parent-friendly language. No cold technical jargon.

## Casing (owner rule, applies to every page and interface)

- Every visible word starts with a capital and continues in lower case, header to footer: headings, body copy, buttons, nav, badges, labels, table headers, alt text and aria labels.
- Write the casing into the copy. Never rely on `text-transform: uppercase` or `lowercase`; both are removed from `styles/typography.css` and `src/dashboardSkin.css`.
- Keep proper nouns, brand (`Ìdíléwa`) and acronyms that only work in caps (AI, API, PNG, WEBM, SVG, USD) in their natural form.
- The "Why Ìdíléwa" splash states the curriculum as "Unlimited Stages". The path now renders from the stage syllabus, so in-app counters follow the same unlimited model and never cap at 20.

## Stage Syllabus

- `src/stageSyllabus.js` owns the expanding path. Forty themed worlds (greetings, family, numbers, market, proverbs, àlọ́, poetry, oríkì, governance, science, and more) rotate through sixteen grammar focuses and six text forms. Every stage changes theme, grammar, form, level, and reading content, so the first thousand stages are unique in every language.
- `stageContent`, `stageMeta`, `stageName`, `buildStageExercises`, and `buildUnits` are the only public entry points. Pages must not re-declare a parallel stage list or a second curated phrase table.
- `buildStageExercises` always returns four steps: word bank, pronunciation flashcard, grammar question, and reading question. Keep the word-bank, grammar, and reading answer keys obvious and unique; `tests/stageSyllabus.test.js` checks them.
- The guidebook and the Translate & Listen deck both read the syllabus, so new themes reach every surface without a second edit.

## UI System (Phase A, live)

`design-system.css` is the single source of truth. New work extends it; it does not add a parallel stylesheet.

- Tokens: `--id-*` only. Scales: `--id-s-1…16` (4px base), `--id-fs-2xs…4xl`, `--id-r-sm…pill`, `--id-e-1…3`, `--id-dur-1…4`, `--id-ease-out|in-out|tap`, `--id-ring`.
- Brand ramp: `--id-forest-900/800/600`, `--id-leaf`, `--id-leaf-soft`, `--id-clay-soft`. No new greens.
- Primitives: `.id-btn` (`--primary/--secondary/--ghost/--danger`, `--block`, `--sm`, `.is-loading`), `.id-field` (`.is-invalid`, `__hint`, `__error`), `.id-card`, `.id-alert`, `.id-badge`, `.id-skeleton`, `.id-empty`, `.id-toast`, `.id-stack`, `.id-well`, `.id-summary`.
- Legacy `.card`/`.btn` rules stay untouched. Adopting a page is a markup change, never a cascade override.
- Motion lives in `src/motion.js` (zero deps, Web Animations API + rAF springs). Hooks: `data-press`, `data-stagger`, `data-tilt`, `data-countup`, `data-sheet`. Feedback helpers live in `src/uiSystem.js` (`toast`, `setFieldError`, `clearFieldError`, `setButtonLoading`).
- Performance rule: animate `transform`/`opacity` only. `tests/uiSystem.test.js` fails the build if any keyframe animates width, height, top, left, margin, padding, box-shadow or filter.
- Every interactive control is 44–48px minimum, inputs are 16px minimum, and `prefers-reduced-motion` is honoured by CSS and by every motion export.
- Emoji are not icons. Use stroked SVG at 1.75px.

## Security Invariants

These are load-bearing. Do not remove them to make a change easier.

- **Every endpoint that spends money or touches data runs through `src/server/requestGuard.js`.** It rejects foreign origins, unlisted methods and oversized bodies, and throttles each caller. Add a new endpoint → add a guard call with its own `scope`.
- **Never call `guardian_rate_limit` outside guardian flows.** It whitelists five guardian action names and answers `false` for anything else, which throttles every caller. Use `consume_ai_conversation_rate_limit` with a 64-hex bucket hash that already contains the scope.
- **Client code is public.** No secret, service key or server token may reach `dist/`. `tests/securityHardening.test.js` scans the bundle and fails the build.
- **Learner progress is private.** The homepage app shell shows stages, XP, streak and My Progress only to a signed-in child or adult learner. Guests and parent/tutor accounts get the sign-in gate, the progress sidebar card and progress stats are hidden, and progress/stats storage is keyed by learner id (`learnerScopedKey`) so one learner's local progress cannot appear for another.

- **RLS is the data boundary.** `scripts/audit-public-data.mjs` probes every table with the public anon key; it must print PASS before any deploy that touches the schema.
- **The speech XP ledger is server-only.** Supabase grants EXECUTE on new functions to `anon` and `authenticated` by default, so `REVOKE ALL ... FROM PUBLIC` alone is not enough. `20261227090000_speech_xp_awards.sql` revokes from `PUBLIC, anon, authenticated`, grants only `service_role`, and the function refuses any `auth.role()` other than `service_role`. A public anon call must answer 401/403 and never reach the insert.
- **`vercel.json` owns the headers.** `/(.*)` carries HSTS, a full CSP, `frame-ancestors 'self'`, `nosniff`, CORP and the permissions policy. A new third-party script or API origin must be added to the CSP or it will be blocked.
- **Browser deterrents must never navigate.** `src/devtoolsGuard.js` only swallows shortcut keys and the context menu. Window-size heuristics misfire on sidebars, zoom and tablets.

## AI Providers And The Voice Service

- **Chat brain:** `src/server/aiConversation.js` resolves one primary provider (`AI_PROVIDER`: `gemini` default, `huggingface`, `groq`, `ollama`) and an ordered fallback list (`AI_FALLBACK_PROVIDER`, comma-separated, e.g. `groq,huggingface`). Fallbacks run only when the previous provider fails for a reason another one might not share — credentials, credits, rate limits, outage — never for a malformed request. A fallback whose key is missing is skipped, never fatal.
- **OpenAI-compatible providers:** `src/server/openAiCompatibleChat.js` owns the payload, the model chain and the error mapping for every `/chat/completions` provider; `huggingFaceProvider.js` and `groqProvider.js` are thin wrappers. Add a new provider by writing a wrapper, not another copy of the request code.
- **Groq:** `src/server/groqProvider.js` calls `https://api.groq.com/openai/v1` with `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`) and `GROQ_FALLBACK_MODELS` (default `openai/gpt-oss-20b,qwen/qwen3.8-27b`). Those three are the models Groq's **free** plan serves; the Llama models moved to its Enterprise tier, so never default to `llama-*`. gpt-oss reasons before answering, so the request sets `reasoning_effort: low`.
- **Hugging Face:** `src/server/huggingFaceProvider.js` calls the OpenAI-compatible router (`HF_BASE_URL`, default `https://router.huggingface.co`) with `HUGGING_FACE_TOKEN`, `HF_MODEL` and an optional `HF_FALLBACK_MODELS` chain. A `402` means the account has no Inference Providers credits; the error carries `code: 'AI_PROVIDER_CREDITS'`.
- **Supabase names:** the conversation handler accepts `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` or the deployment's `NEXT_PUBLIC_SUPABASE_URL`/`VITE_SUPABASE_PROJECT_URL` and `SUPABASE_SECRET_KEY`, plus `SUPABASE_PROJECT_REF` as a last resort. Missing configuration answers `503`, never a silent empty reply.
- **Voice service:** `api/plotweaver/[...path].js` serves translation, speech, transcription, voice discovery and voice cloning, and every one of those routes uses Plotweaver (`PLOTWEAVER_API_KEY`, or the legacy `Idilewa` name) first. `src/server/voiceService.js` runs on the same `GEMINI_API_KEY` the chat uses (models `GEMINI_TTS_MODEL`, `GEMINI_AUDIO_MODEL`, each with a model fallback chain) and is the backup only when Plotweaver cannot answer (no key, `access_expired`, credits, rate limit or outage). `/api/translate` keeps the same order. Only the server holds keys; the browser calls `/api/plotweaver/*` and `/api/translate` through `src/voiceClient.js` and `src/plotweaverClient.js`.
- **Function budget:** Vercel Hobby allows twelve serverless functions and a test enforces it. Add capability to an existing route instead of creating a new function file.
- **Client degradation:** `src/languageLab.js` and `app.js` post chat to `/api/ai/conversation` and go through `src/voiceClient.js` (`synthesizeSpeech`, `transcribeSpeech`, `translateWithService`) for everything spoken or translated. The phrasebook `translateText` is offline and separate; do not reuse the name for the network call. Every path falls back to the curated lesson engine or the device voice, so a provider outage never leaves a learner with an empty screen.
- **Pronunciation playback is preloaded, not delayed.** `app.js` warms the visible Listen phrase after paint, on `pointerdown` and on focus, and `src/voiceClient.js` deduplicates an in-flight speech request so a prefetch and a click share one network call. Normal `POST /api/plotweaver/speech` playback does not run the extra tone-reference transcription; an operator can request it with `?tone=1` when checking a phrase. Keep the fast path fast; the learner assessment endpoint still grades words, tones and clarity.
- **Voice progress is learner-only.** `app.js` shows the Language Academy progress summary and `#/voice-progress` only to a signed-in `child` or `adult`; guests get the sign-in gate, matching the homepage shell's `app-learner-locked` rule.

## Plan Entitlements (single source of truth)

- `src/billingCatalog.js` holds the child allowance: `free` and `premium` allow **2** child profiles, `family` allows **5**, and only `family` sets `zoomLessons` and `familyTasks`.
- `src/server/planEntitlements.js` is the only place that reads `subscriptions`. A plan counts only when its status is `active` or `trialing`; `past_due`, `canceled`, `incomplete` and `unpaid` fall back to the base allowance.
- Child creation in `src/server/childRegistration.js` counts managed children plus children claimed through `guardian_access_requests`, then re-counts after the insert so two concurrent taps cannot exceed the plan.
- `supabase/migrations/20261216000000_child_profile_limits_two_five.sql` keeps `create_parent_managed_child` at the same 2/5 numbers for any other caller. Do not reintroduce the old 1/4 limit.
- Family tasks require the Family plan for a parent and for a child, checked against the parent's own subscription.
- Pricing copy lives in `pricing.html` and `src/paymentTierMotion.js`; change it in both whenever a limit changes.

## Cross-Dashboard Visibility

- `src/server/profileDirectory.js` is the only place that turns a stored profile photo into a URL. Tutors keep theirs in the private `tutor-profile-media` bucket, so `signProfileAvatars` asks for a one-hour signed link; learners and parents keep a public `avatar_url`. `avatarUrlFor` prefers the signed link and falls back to `avatar_url`, then to initials in the client.
- Signing failures are logged and swallowed. A broken photo must never take a dashboard down; the card shows initials instead.
- `listRegisteredTutors` returns every tutor whose `tutor_directory_listed` is true (the column defaults to true, so it means "every tutor who joined, minus the ones who opted out"). Never bypass that flag to show a tutor who asked to stay hidden.
- `/api/dashboard/child` returns `tutors` (approved connections) and `directory` (listed tutors not yet connected); both carry `avatarUrl`. `/api/dashboard/parent` returns `tutors` (approved) and `tutorDirectory`. `/api/dashboard/educator` returns `educator.avatarUrl` plus, for approved connections, `learnerBio`, `learnerAvatarUrl`, `parentName`, `parentBio` and `parentAvatarUrl`.
- The public tutor directory is no longer rendered. The child and parent dashboards show approved connections only; the `directory` and `tutorDirectory` fields remain in the API for server-side use, but no page lists them.
- A **pending** connection stays name-only in the tutor dashboard. `src/tutorDashboardMapping.js` copies family detail only when `status === 'approved'`, which is the promise the consent copy makes to parents. Do not widen it.
- `src/server/familyDirectory.js` builds the reverse view: every parent who signed up, with their learners. `/api/dashboard/educator` returns it as `families`. Only display name, bio, photo and each learner's name, age group and bio leave the server — a guardian email is used to match a claimed learner account and is never returned. Both tutor pages (`educator-portal.html`, `tutor-workspace.html`) render it as the "Registered Families" section.

## Tutor Verification And The Marketplace

- A tutor is **verified** only when three facts hold at once: `status === 'approved'`, the £5 fee is recorded, and all six required documents are on file. `isVerified` in `src/server/verificationStore.js` is the single definition. Never recompute it in a page or a component.
- Verification records are JSON documents in the private `tutor-verification` bucket (`<tutorId>.json`). There is no SQL migration runner in this deployment, so the bucket is the store. Evidence files live under `documents/<tutorId>/` and are uploaded through a short-lived signed URL from `POST /api/verification/upload-url`.
- Only the server reads that bucket. `publicVerification` returns `{ verified, badge, permission, reviewedAt }` and nothing else; document paths, reviewer notes and payment references never leave the API.
- `/api/marketplace/tutors` returns `verified` first, then `tutors`. Only verified cards carry `badge: 'Verified tutor'`. Unverified tutors get `badge: ''` and `verified: false`, and the page must never render a badge for them.
- `/api/verification/*` is tutor-only (`educator` or `tutor` role) except `config`. Reviewer routes (`queue`, `review`) require the `x-verification-admin` header to match `VERIFICATION_ADMIN_KEY`; when that variable is unset the routes answer 503 instead of falling open.
- The public `tutors.html` marketplace page was removed. `/tutors` and `/tutors.html` permanently redirect to `/journey`, and no nav, dashboard or learner page links to a tutor directory. `tutor-verification.html` remains the tutor-only requirements page and is linked from the tutor account menu (beside Profile & Availability and Sign out) and the tutor workspace header.
- The journey to keep intact: register → application → admin review → teaching permission → badge → parent approval → booking → classroom. Teaching permission is granted per audience (`child`, `adult`); the badge needs the fee, the documents and the approval together.
- The Vercel Hobby plan allows **12 serverless functions per deployment**, and `api/` already holds twelve. A new endpoint therefore cannot ship as its own file: add it to an existing router and rewrite the public URL in `vercel.json`. `tests/serverlessFunctionBudget.test.js` fails the suite when the count grows.
- `/api/marketplace/tutors` and `/api/verification/:action` are rewritten onto `api/dashboard/[...path].js`, which dispatches them before its dashboard routes. The `[...path]` catch-all matches **one** path segment only, so the rewrites collapse the public URL into a single segment and pass the verification action as `?action=`. Keep that dispatch order; the marketplace URL remains available server-side but has no client UI, and verification clients keep calling the clean URL.
- `nativeAppPages` in `src/standaloneAppRoutes.js` decides which HTML files build as real pages. A route missing from that set is replaced with a redirect stub, so add new pages there as well as in `vite.config.js`.


## Child Profile Emails

- Creating a child profile sends **one** email: `sendChildSignInEmail` to the child's own address, carrying the permanent family code and the one-time sign-in code.
- `src/server/childRegistration.js` is the only sender. If the send fails the handler removes the child row, the learner sign-in and the guardian approval record, so a guardian never ends up with a profile nobody can sign in to.
- There is no consent gate: a profile created by a signed-in parent is `active` immediately, and no `/api/guardian/consent` route, consent page or `parent_consents` write exists. `parent_consents` is legacy audit data only.

## Tutor Workspace: Registered Families

- `educator-portal.html` is the live tutor dashboard; `src/tutorLiveData.js` (injected by `vite.config.js`) fills its `state` from `/api/dashboard/educator`, including `state.families`.
- Family cards must stay openable: the card carries `data-action="family"`, the heading is a `.family-open` button, learner chips are `data-action="family-learner"`, and a "View family →" button closes the card. Styles come from `src/tutorFamilyLinks.css`.
- `familyPage()` (page name `Family`) shows the guardian card and one row per learner with their approval state. Approved learners match by folded name against `state.learners` and open Learner Progress or Booking; unapproved ones explain that the guardian must approve the connection first.
- Keep the side nav lit on "Registered Families" while a family is open, and never leave a dead button: the page's `refresh` action reloads so live data is fetched again.

## Homepage Entry and Role Separation

- The splash is followed by the sign-in popup (`openAuthDialog({ role: 'parent', mode: 'signin' })` from `src/splashReveal.js`). No module may send a visitor straight to a dashboard or to the login page.
- `src/homepageProgressSync.js` must never redirect on `/`. It used to push parents, tutors and learners to their dashboards; that behaviour is gone on purpose.
- `src/homeRoleGate.js` shows a short hand-off card to any signed-in visitor on the homepage, addressed as "Signed In As <Name>" in title case (`displayName` title-cases all-lowercase names, leaves mixed casing alone). It names the page that belongs to the account and opens it on its own after `HANDOFF_DELAY_MS` (5s, with a progress bar); the button goes straight away. Parent → `/parents.html#/parent-dashboard`, tutor/educator → `/educator-portal.html#/tutor-dashboard`, child/adult → the learning space (`#learning` is scrolled into view and the card steps aside). It never signs anyone out. `#main` and `#site-header` are `inert` while the card is up.
- The learning space belongs to `child` and `adult` accounts. Parents and tutors reach lessons only through a child's credentials.
- `homeRoleGate.css` is linked from `index.html` (not imported by the module) so the module stays importable in Node tests.

## Child Profile Access (delete and restore)

- **Delete** (`DELETE /api/guardian/children` with `{ childId }`) is reversible: it sets `children.status` to `withdrawn`, and `setChildSignInBlocked` bans the learner auth user (`ban_duration`) so the password stops working. The child row and sign-in stay so the profile can come back.
- **Restore** (`POST /api/guardian/children` with `{ action: 'restore', childId }`) sets the child back to `active` and unbans the learner. No consent record is read or written.
- **Permanent delete** stays `DELETE` with `{ delete: true }`; it removes the child row, the learner sign-in and any legacy `parent_consents` rows.
- `assertChildProfileActive` (`src/server/childAccess.js`) re-checks `children.status` on every `/api/dashboard/child` request, because a session opened before the delete keeps its token until it expires.
- The parent dashboard lists `pending_consent`, `active` **and** `withdrawn` children so legacy rows still render and deleted profiles stay restorable. New profiles are always created `active`.

## Credentials (verified 2026-12-16)

The owner already stores every provider credential in OpenHands Secrets. Do not ask for new tokens; use these names.

`docs/agent-access.md` records the same list with each token's scope, how to create or rotate one, and the three commands that prove all three providers still answer. Run those three first when a push, a deploy read or a SQL call fails.

- `GITHUB_OPENHANDS_TOKEN` — classic PAT, scopes `admin:org`, `repo`, `workflow`, `write:packages`, expires **2027-03-16**. Use it for every git write and for `gh` (`GH_TOKEN="$GITHUB_OPENHANDS_TOKEN" gh ...`).
- `GITHUB_TOKEN` — short-lived read-only broker token (no scopes, expires 2026-12-19). Reads only; a push with it returns 403.
- `VERCEL_OPENHANDS_TOKEN` — team-scoped Vercel token. Project `prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7`, team `team_jzWxJAvAEblhtwFiugbn6pYA`. Reads project, deployments and env var names. There is no `VERCEL_TOKEN`.
- `SUPABASE_ACCESS_TOKEN` — Management API and SQL for project `jimiykxrjetomvpeoaeu` (`https://api.supabase.com/v1/projects/.../database/query`).
- `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` — legacy `service_role` JWT for PostgREST. Server-side only; never a `VITE_` variable.

`~/.gitconfig` runs a credential broker that answers first with the read-only token, so a plain `git push` fails. `.git/config` therefore resets the helper list and answers from `$GITHUB_OPENHANDS_TOKEN`:

```
git config --local --add credential.helper ""
git config --local --add credential.helper '!f() { test "$1" = get || return 0; echo username=x-access-token; echo "password=${GITHUB_OPENHANDS_TOKEN}"; }; f'
```

Re-apply that in a fresh workspace before pushing.

## Google Sign-In Branding

- Google's account chooser shows the **OAuth consent screen app name**, not Idilewa's page title. When that field is blank, Google falls back to the OAuth redirect host (`jimiykxrjetomvpeoaeu.supabase.co`).
- The live OAuth client is `73191114288-nrrs9l5no0rck0idh15mql9smeib73or.apps.googleusercontent.com` in Google Cloud project `73191114288`. Set **App name** to `Idilewa`; add `idilewa.com` as an authorized domain.
- Do not try to set the name with an `app_name` query parameter. Google ignores it; the setting is owned by Google Cloud.
- Runbook: `docs/google-oauth-branding.md`. Verify with `npm run check:google-branding`.
- A Supabase custom auth domain such as `auth.idilewa.com` removes `*.supabase.co` from the redirect too. Only change `VITE_SUPABASE_URL` after the domain resolves and serves Supabase Auth.

## Support Messaging

- `src/supportComposer.js` is the only support form. It posts to `/api/guardian/contact`, which sends through Brevo to `SUPPORT_EMAIL`. Never add a second contact form, and never route a support CTA through `mailto:` alone.
- Any link or button carrying `data-support-message` opens the composer. Keep the `mailto:` href as the no-JS fallback, and use `data-support-topic` / `data-support-prefill` to carry context.
- `supportAssistant.js` imports the composer, so every page that gets the help bubble also gets the composer. Policy pages whose HTML is replaced by an SPA stub are rendered from `app.js`; put triggers there, not in the stub file.
- Tutor-to-family direct messages stay off. Families message the Idilewa team; tutors reach them only through a parent-approved connection request.

## Homepage Splash

The splash in `index.html` is a welcome, never a gate. It may hold the page for one bounce of the wordmark (about 2 seconds) and must end on a tap, a key or a touch. Do not raise the hold time and do not ship it without a skip.

## Reference Material

`design-systems/duolingo/DESIGN.md` is a third-party reference kept for motion timing, layout rhythm and typographic scale only. Its palette is never adopted: Idilewa's colours come from the tokens in `design-system.css` and nowhere else.

Motion runs on the `--id-dur-*` and `--id-ease-*` scale. A control does not invent its own duration; if a new step is genuinely needed, add it to the scale rather than hardcoding a number.

## The Front Door

`journey.html` (`/journey`) is what a visitor meets after the splash: four cards — learn, parent, teach, explore. The splash in `index.html` sends anyone without a stored session there and keeps the splash opaque until the page paints, so nothing flashes. Two exceptions stay on the app: a stored session, and any `?view=` in the query string, which is someone asking for a specific page.

It is a standalone page, so it is listed in `standalonePages` (`src/standaloneAppRoutes.js`) and in the native-page list in `tests/standaloneAppRoutes.test.js`. It loads `design-system.css` plus the shared layers, never `styles.css` — so it may only use tokens those files define.

## Copy Casing

Write interface copy and prose in natural sentence case: "Our language. Our future.", "Pick a language to begin", "Get started", "I already have an account". Do not title-case every word, because it makes headings and paragraphs hard to read.

Write the casing into the copy. Do not shout it with `text-transform: uppercase` and do not whisper it with `lowercase`. When a global rule forces a transform (for example `html body h1` in `styles/typography.css`), override it on the surface you are working on rather than leaving mixed casing behind.

Three exceptions keep their own form: the Ìdíléwa wordmark stays as drawn, proper nouns keep their diacritics (`Yorùbá`, `Kiswahili`), and a localised sentence in Yorùbá, Igbo, Hausa or Kiswahili keeps native orthography instead of being sentence-cased word by word.

## Retired Pages

`welcome.html` and `profile.html` are retired. The splash sends visitors to `/journey`, and `/welcome` and `/welcome.html` permanently redirect there. The old learner profile redirects to `/learner-portal.html`; all learner workspace links point at the live portal.

## The Courses Page

`courses.html` (`/courses`) is the Course Discovery V1.1 catalogue: a two-column forest hero, then the filter card (search, learning format, who is learning), category tabs, the live count and a section per category. It is a standalone page, so it is listed in `standalonePages` and in the native-page list in `tests/standaloneAppRoutes.test.js`, and it loads `design-system.css` plus the shared layers and `styles/courses.css`, never `styles.css` or `dashboardSkin.css`.

- `src/coursesCatalog.js` owns the data and the filtering: `COURSE_CATEGORIES`, `COURSE_CATEGORY_TABS`, `COURSE_CATEGORY_SUBTITLES`, `COURSE_FORMATS`, `COURSE_AUDIENCES`, `COURSES`, `foldCourseText`, `filterCourses`, `groupCourses` and `courseCountLabel`. A page must not keep a parallel programme list.
- `src/coursesPage.js` renders the tabs, filters and cards from the catalogue and opens one native `<dialog>` per "View programme" button. An unknown category, format or audience falls back to everything rather than an empty page.
- Search folds case and diacritics, so a parent who types `yoruba` still finds `Yorùbá` and `Global Yorùbá Kids Academy`.
- The header shortcuts (Live classes, Find a tutor, More learning, Explore live classes) live inside the shared menu and set the matching filter; they do not carry a second list.
- The app's More grid carries the entry point (`src/homeAppShell.js`, a `p1-more-card` linking to `/courses`); `journey.html` links it from its footer. Nothing else advertises the catalogue, so adding a surface means adding a link.
- The pay-off is a programme card per course, not a marketing tile: tinted art panel with the subject symbol, the format badge, the title, one sentence and a "View programme" button that opens the details dialog. Three cards a row (`repeat(auto-fill, minmax(300px, 1fr))`): a four-up grid left one lonely card under a five-course category.
- `tests/coursesPage.test.js` holds the catalogue shape, the filters, the page wiring, the V1.1 palette, the breakpoints and both entry points.

## The Catalogue Header (courses and the Heritage Library)

Courses and the Heritage Library are standalone pages with no app shell, so they carry one shared header instead of their own link rows: `src/catalogueHeader.css` (the `.idch` block) plus `src/catalogueHeader.js` (the behaviour).

- The bar holds the brand lockup and a hamburger. Every destination — Learn, Find a class, Explore, and the Get started / Sign in pair — lives inside the panel it opens, so nothing wraps on a narrow screen. A page that reuses `.nav`, `.brand` or `.nav-links` for its own row is doing it wrong.
- The brand is the site-wide lockup (`.idilewa-brand-lockup` from `src/brand.css`: `/assets/idilewa-mark.png` plus `.idilewa-brand-word`), never a re-typed wordmark.
- `wireCatalogueHeader` owns the state: `aria-expanded`, an `aria-label` that flips between "Open site menu" and "Close site menu", `hidden` on the panel, close on a chosen link, close on a click outside the bar, and Escape closes and returns focus to the button. Controls are 44px tall.
- The page sets only two variables: `--idch-max` (the shell width) and `--idch-canvas` (its own background), so the sticky strip hides scrolling content cleanly. The strip is opaque on purpose — a translucent one let headings show through while scrolling.
- Colour rules are written as `.idch .idch__cta` and friends: a page rule such as `.lib-page a { color: inherit }` outranks a single class and would otherwise paint the button label dark green on dark green.
- **`html, body { overflow-x: clip }` is load-bearing.** `overflow-x: hidden` turns the root into a scroll container and the sticky bar then scrolls away. `design-system.css` used `hidden` and, because the build emits it last, every built standalone page lost the sticky header. `tests/catalogueHeader.test.js` fails if either `design-system.css` or `src/ui-polish.css` goes back to `hidden`.

## The Pricing Page

`/pricing` is the V2 plan page (`pricing.html`, `src/pricingPlans.css`, `src/pricingPage.js`), shipped 2026-12-16. Prices come from `src/billingCatalog.js` — Free £0.00, Premium Learner £9.99/month, Family Plus £12.99/month — and every currency is a converted GBP price. The old `$0 / $49 / $29` page with tier tabs is gone; nothing else in the repo carries plan prices.

Two rules keep the page honest. First, the comparison table's price rows carry a cell for all three plans, free included: the free cells are priced by the same loop as the paid ones (`for (const planId of ['free', ...PAID_PLANS])`), so switching currency or period cannot leave a blank column. Second, the table fits a phone — below 640px it drops the 560px minimum width and lays out in four fixed columns so feature names wrap and values stay whole. A 560px table inside a 358px frame is clipped, not merely scrollable.

The hero carries the plan photo (`/assets/aistudio/v5-m-pricing_edcb14cf.webp`, 800px variant in the srcset): 680px wide on a desktop, the full card width on a phone, one `aspect-ratio: 16 / 9` and one `object-fit: cover` so both widths show the same photograph rather than a crop of it. Do not give it a fixed height; that is what turns one picture into two different ones.

The plan cards stack below 960px and keep every part: flourish, price, period, savings, features and button. Verify at 375px, 390px and 1440px before shipping a change here.

Plans and checkout exist only as standalone pages. The app shell redirects `#/pricing` to `/pricing.html` and `#/payment` to `/payment.html` in `render()` and has no pricing view of its own; `tests/pricingPage.test.js` fails if `app.js` renders one again. The FAQ and support-assistant knowledge carry the same three plans and prices, so a price change means updating `src/billingCatalog.js`, `src/faqKnowledge.js` and `src/supportAssistantKnowledge.js` together.

## Bank Transfer Payments

`/payment` has a manual Bank Transfer tab backed by `readBankTransferConfig` in `src/server/billing.js` and `renderBankTransferPanel` in `src/paymentPage.js`. The bank tab never calls Stripe. It shows signed-in parents the account name, account number, sort code, the amount in the bank currency and a payment reference, plus copy details and email payment proof actions.

- Vercel variables: `IDILEWA_BANK_NAME`, `IDILEWA_BANK_ACCOUNT_NAME` and `IDILEWA_BANK_ACCOUNT_NUMBER` are required; the tab shows a support message until all three exist. `IDILEWA_BANK_SORT_CODE`, `IDILEWA_BANK_ROUTING_NUMBER`, `IDILEWA_BANK_IBAN`, `IDILEWA_BANK_SWIFT`, `IDILEWA_BANK_CURRENCY` and `IDILEWA_BANK_INSTRUCTIONS` are optional. `SUPPORT_EMAIL` receives the proof.
- These are public business details, not secrets, and the server reads them at request time through `GET /api/payments/config`. Adding or changing them in Vercel needs a new deployment; they are never baked into `dist/`.
- Bank details saved in Vercel do not activate Stripe. Card and Link still use Stripe, and they only charge when the Stripe account reports `charges_enabled: true`. Check it with `GET /api/payments/config?diagnose=1`; the account's bank and payout details belong in the Stripe Dashboard, not Vercel.
- The payment tables accept ngn and usd by default. Apply `supabase/migrations/20261226140000_checkout_currencies.sql` before selling in GBP, EUR, JPY, CAD or AUD by card; without it the payment row fails its currency constraint.

## Stripe Checkout

- The live Stripe account has Managed Payments enabled by default. Stripe rejects `allowed_payment_method_types` with an invalid-request error while that mode is on, so `buildStripeCheckoutSessionParams` sets `managed_payments: { enabled: false }` on every Checkout Session. Keep that flag with the payment-method filter; without it the card form cannot start and every checkout attempt returns 502.
- **The Pay button sends a filled form to Stripe.** Refusing to submit on `checkout.canConfirm` showed "Some details are missing or invalid" to a buyer whose card had been filled in by Link, and no request was ever made, so nothing could say which field Stripe wanted. Only an empty element is refused (`Enter your card details to continue.`); everything else calls `confirm()` and shows Stripe's own sentence in the alert. The hint is suppressed while submitting so a spinner never shares the screen with a warning, and a `RETURN_URL_CONFLICT` refusal restarts the form with "This payment form was out of date, so Stripe did not take the payment." instead of a Stripe internal.
- **`return_url` belongs to the session, never to `confirm()`.** The server sets it in `buildStripeCheckoutSessionParams`; the browser calls `checkout.confirm({ redirect: 'if_required' })` with no `returnUrl`. Stripe throws "You cannot provide `returnUrl` to confirm() when `return_url` was already provided when creating the Checkout Session", and that throw stopped every card at the Pay button with the money never moving. One return URL, in one place. `tests/stripeCheckoutResilience.test.js` fails if `returnUrl` reappears in `src/stripeCheckout.js`.
- **A charged card is never reported as a failure.** Stripe attaches the subscription a beat after the money moves, so `persistCompletedSession` answers `pending` — not an error — when the session is not yet `complete`, is not settled, or has no subscription linked yet. `sessionIsSettled()` treats `paid` and `no_payment_required` as settled. Every owner, plan, amount and currency mismatch is still refused outright. The webhook answers non-2xx while the subscription is missing so Stripe delivers the event again, and the browser looks four times over ten seconds (`settleAfterConfirm`) before it says a word about failure.
- **A confirmed payment answers with its receipt.** `src/paymentHistory.js` owns the receipt and the history dialog on `/payment`: `paymentViews`, `paidTotals`, `receiptMarkup` and `historyMarkup` are pure, and `initPaymentHistory({ getToken })` binds the `<dialog id="paymentHistoryDialog">` in `payment.html`. `verifyReturn` opens it on the paid branch with `highlightNewest`, and the panel keeps a **View payment history** pill plus an inline link so it can be reopened. It reads `GET /api/payments/history`, which already existed and returns the signed-in parent's own rows. Totals are per currency and never summed across them; a status the page has not met reads as "In progress", never "Paid"; a failed fetch still shows the receipt from the local quote, then its own retry. Styles are the `.ph-*` block at the end of `styles/subscription-pages.css`, loaded by `payment.html` and `pricing.html` only.
- Fulfilment stays on the server. The page never activates a plan: `/api/payments/verify` and the `checkout.session.completed` webhook both go through `persistCompletedSession`, so closing the tab after paying still activates the subscription.

## Family Task Delivery

A task is written to `family_tasks` first and delivered second, in `deliverAssignment` (`src/server/familyTasksHandler.js`). The dashboard notification is the fallback that always works; email is the extra.

- A task a parent sends from the family dashboard is emailed to the learner's own address (`profiles.email`), because a child signs in with a real mailbox. The parent is never emailed their own action.
- A tutor's task goes to the learner **and** to the guardian, and is refused outright when the guardian link is missing.
- An adult learner setting their own work gets no email.
- A lesson with no address on file is skipped rather than attempted, and the task still lands on the dashboard. The response says which of the two happened, and both the composer (`src/familyTaskStudio.js`) and the page (`src/familyTasks.js`) repeat that message instead of inventing their own.
- The button says **Send task** everywhere a new task is created. `Save changes` remains for editing an existing task, because an edit is not a send.
- Mail needs `IDILEWA_BREVO` (plus `BREVO_SENDER_EMAIL`/`BREVO_SENDER_NAME`); without it `sendAssignmentEmail` returns false and nothing is lost.

## Plotweaver Voice (the paid studio)

`PLOTWEAVER_API_KEY` is the account behind every voice product. It lives in Vercel's **production** target and is read only on the server, by `api/plotweaver/[...path].js` and `api/translate.js`. It is never sent to a browser.

- **Adding or rotating the key requires a new deployment.** Vercel injects environment variables at build time, so an existing deployment keeps the old (or missing) value. `GET /api/plotweaver/diagnostics` reports `key.configured` and `key.source`; both must be set before blaming the code.
- The proxy covers speech, transcriptions, translations, cloned voices (`POST /v1/voices`), one-off reference speech (`/v1/speech/clone`) and the language and voice catalogues. Lesson pages never name a provider: they call `src/voiceClient.js`, which calls `src/plotweaverClient.js`.
- Provider truth travels in the `X-Voice-Provider` header (`plotweaver` or `idilewa`), and `voiceProviderLabel`/`voiceProviderNote` turn it into words a learner can read.
- **An account-level refusal (401/402/403, `access_expired`) falls back to the Ìdíléwa backup voice even when the caller named a voice**, because no voice can answer from an expired account and silence teaches nothing. Transient failures (5xx, timeouts) still refuse rather than swap a named voice.
- `GET /api/plotweaver/status` says `studioVoice` (a key is present) **and** `studioVerified` / `studioReason`, taken from the last real call this instance made. A key on its own proves nothing: Plotweaver answers `/v1/languages` and `/v1/voices` even when the access period has ended.
- `GET /api/plotweaver/diagnostics?probe=1` (same-origin only) sends one real call per service and returns a `verdict` with the sentence the owner needs. `access_expired` means renew the plan at app.plotweaver.app, then update the key and redeploy.
- `GET /v1/usage/summary` on the account answers `totals.failed_requests`; a large count with `successful_requests: 0` is the signature of an expired access period rather than a code fault.
- `GEMINI_TTS_MODEL` is pinned in Vercel, and a pinned model that is **listed** can still be dead: `gemini-2.5-flash-preview-tts` appears in the key's model list and never answers, which cost every cold instance 15s and then failed the phrase. The pin is `gemini-3.8-flash-tts`; `?probe=1` reports `backup.models.configuredAvailable` and the live `X-Voice-Model` header names the model that actually answered.
- Verified end to end on idilewa.com with the studio refused: speech 200 in ~6s (`x-voice-provider: idilewa`, `x-voice-model: gemini-3.8-flash-tts`), a spoken Yorùbá phrase transcribed back correctly, translation served by Gemini, and cloning answering 403 with the renewal sentence.

## Pronunciation Assessment

Recording is evidence, not a result. A lesson completes, unlocks the next stage and awards XP only after `/api/assess-speech` returns `status: 'passed'`; the server transcribes the clip and compares words, tones, sounds and flow.

- `src/speechAssessment.js` is the pure scoring engine (`assessPronunciation`, `compareContourTones`, `normalizedPitchLevels`). It is shared by the browser and the serverless handler, so it must stay free of DOM and network code.
- `src/pitchAnalysis.js` owns the autocorrelation detector and RMS helper used by the tone studio, the live recorder and the tests. One detector, not two.
- `src/voiceAssessment.js` is the browser side: `startSpeechRecording` records one phrase with a 10-second ceiling and returns the blob plus its acoustic profile (`voicedRatio`, `averageRms`, `durationMs`, `pitchSamples`); `assessSpeech` posts them to `/api/assess-speech`.
- `src/speechScorecard.js` renders words, tones, sounds, flow, clarity, the overall score, the expected-versus-heard tone trace and Momo's correction. Styles live in `styles/speech-scorecard.css`, imported by `app.js` and `src/homeAppShell.js`.
- `/api/assess-speech` is a Vercel rewrite onto `api/plotweaver/assess`. It is not a new function file, because the Hobby plan allows twelve. Vercel passes the original public path to the function, so `getRoute` maps `/api/assess-speech` to the `assess` action explicitly; without that mapping the catch-all answers 404. The handler transcribes through Plotweaver first, falls back to the Gemini voice service, then scores locally. It charges the voice credit and is multipart-only.
- The score weights are words 40%, tones 30%, sounds 20% and flow 10%. Missing signals are removed and the remaining weights are renormalised. Sounds are a syllable-level approximation (`soundAccuracyFor`), not a phoneme model; do not rename the metric to phonemes until a real acoustic model is in place.
- Tone accuracy needs `acoustic.pitchSamples`. Tone marks in the transcript are not proof of pronunciation: a Yorùbá, Igbo or Hausa result passes only when `tone.source === 'pitch'` and `toneAccuracy >= PASS_TONES`. Without a measured contour the status is `needs_improvement`, `toneAccuracy` stays null and the guidance asks for a re-record; never invent a tone percentage from words or marks.
- A level target (M-M, L-L, H-H) has no contour to correlate, so it is scored by how steady the voice stays. Correlating a constant expected series always returns 0 and would fail every level word such as `Omi`; do not put it back.
- The phase 2 flashcard plays the learner's clip back after Stop and keeps a "Play recording" button for a second listen. On iOS the automatic playback may be blocked, so the button is the reliable path, not an optional extra.
- Reference clips are checked against the same written tones. `src/server/speechReference.js` scores a generated WAV and `api/plotweaver/[...path].js` tries the next native voice when the default misses, then caches the voice per phrase. `src/server/wavAcoustic.js` turns the provider WAV into the browser acoustic profile. Only short phrases are checked; story-length audio is left alone. A learner must never be taught a contour the checker will fail.
- A short reference (two words or fewer) must also transcribe back to the expected word before it is kept. The chosen voice is cached, even a best-effort one, so the two extra voices and transcriptions run once per phrase, not on every Listen.
- A one-syllable level tone has no second syllable to contrast, so it is scored on steadiness across the syllable. A different level cannot be separated without a speaker baseline; do not pretend it can. Natural drift up to about a quarter of the median pitch still passes.
- The recogniser writes the Yorùbá labial-velar p as ukpa or kp, drops a final n or l in some short words, and swaps b for d in Adé. `WORD_ALIASES` in `speechAssessment.js` accepts the measured forms of Pupa, Ilé, Ìtàn, Rìn and Adé only; do not widen it into a general fuzzy matcher.
- STORM is the first transcript. When its word accuracy is below 85, `serveAssessment` asks the Gemini audio model once and keeps the backup only when it reaches 80 and beats the first by 10 points. That rescues a short Yorùbá word STORM dropped; it does not relax the word, tone or overall pass gates.
- A transcriber can split one written word (`káàsán` becomes `ká san`) or join words. `alignWords` compares each expected word with a short window of the joined transcript, and `speechSoundUnits` ignores spaces, so token boundaries do not turn a correct phrase into a failure.
- The provider default voice for Yorùbá is overridden to `folake` in `defaultVoiceIdFor`: `aderonke` flattened the final high of `Ẹ káàsán` below the tone pass line, while `folake` keeps a measurable rise. A caller who names a voice still keeps it.
- A silent or noisy clip is `no_speech` or `unclear`, never a pass. Clarity gates a retry and is not part of the overall score, so background noise does not quietly lower a learner's mark. Thresholds live in `src/speechAssessment.js` (`PASS_WORDS` 80, `PASS_TONES` 70, `PASS_OVERALL` 80, `PASS_CLARITY` 45); change them there, not in a page.
- XP is server-awarded. The browser sends the learner's bearer token and a stable `lessonKey`; `src/server/learningXp.js` verifies the session and calls `award_speech_xp`, which writes the `speech_xp_awards` ledger and increments `profiles.points`. The unique key on `(user_id, lesson_id)` stops repeat passes farming points. The migration is `supabase/migrations/20261227090000_speech_xp_awards.sql`. Until it is applied, the award falls back to a reserved `[xp]` row in `voice_submissions` plus a profile points update, so XP still saves; apply the migration for the clean unique ledger.
- Cost controls are part of the feature, not an optimisation afterthought. `isSilentAcoustic` refuses a silent clip in the browser before any audio is uploaded; `assessSpeech` caches one result per recording for two minutes and shares an in-flight request, so a double tap cannot bill twice; `startSpeechRecording` asks for mono 16 kHz and records Opus at 32 kbps with a plain-recorder fallback; `src/voiceClient.js` caches identical speech and translation calls for thirty minutes. Do not remove one of these without replacing the saving it makes.
- Multilingual validation is per language. Yorùbá, Igbo and Hausa are scored for lexical tone; Kiswahili is not, and its `toneAccuracy` stays null rather than pretending a percentage. The tests cover each language code, not just Yorùbá.
- Both speaking surfaces use it: the Speaking Practice page in `app.js` (`#/voice-practice`) and the phase 2 flashcard runner in `src/phase2LearningPath.js`. The flashcard Check button stays disabled until the recording passes.
- `tests/speechAssessment.test.js` covers pass, wrong words, wrong tones, unverified tones, split transcripts, silence, local silence refusal, duplicate uploads, partial transcripts, sound/flow scoring, multilingual tone handling, anonymous XP refusal, pitch detection, escaping and the real multipart client. `tests/voiceClientCache.test.js` covers the speech and translation cache. `tests/voicePracticeInterface.test.js` and `tests/introMotion.test.js` assert the new gating copy.

## Phone Tab Bar

One bar exists for the whole app, built in `renderMobileNav()` (`app.js`) and styled by the "Phone tab bar" block at the end of `styles.css`. Do not add a second mobile bar or restyle the item classes anywhere else; the cream pill and the full-width white bar that used to live in the middle of the stylesheet are gone on purpose and `tests/mobileTabBar.test.js` fails if either returns.

- Shape: a dark charcoal pill, `60px` tall, `999px` radius, inset `12px` from the sides, floating `10px` above `env(safe-area-inset-bottom)`. It is a `repeat(5, minmax(0, 1fr))` grid at `max-width: 959px` and is hidden entirely on parent, tutor and AI conversation pages.
- Slots: Home, Learn, Explore, Family, and the account face last. Icons only at `24px` with a `2px` stroke; labels stay in the markup as `.mobile-tab-label` and are hidden visually, never removed.
- Current tab: a cap of `rgba(255, 255, 255, 0.16)` with the icon at full white, plus `aria-current="page"`. No underline, no coloured icon chip.
- The face falls back from `user.avatar` to initials to a plain figure, so a signed-out visitor still sees a person, not a broken image.
- Clear the bar: `#main` keeps `116px` of bottom padding, and the support bubble sits `90px` up (`166px` for its panel).

## Performance Invariants

- `src/server/ttlCache.js` is the only TTL cache. It stores the in-flight promise, so concurrent callers share one load; `invalidateCached(prefix)` clears a family of keys. The public tutor marketplace reuses it for 60 seconds and sends `s-maxage=60, stale-while-revalidate=300`.
- `src/server/concurrency.js` owns bounded parallelism (`mapWithConcurrency`). Storage listings and signed URLs run six at a time; never fan out an unbounded `Promise.all` over user data.
- Batch by default: one `.in('id', ids)` lookup instead of a query per row, one `createSignedUrls` call per recording, one insert for a classroom audience, one delete for expired push devices. `tests/performanceQueries.test.js` fails if any of those regress.
- Public configuration reads (`/api/marketplace/tutors`, `/api/verification/config`, `/api/payments/config` without `?diagnose=1`) may be cached at the CDN. Anything personalised or diagnostic stays `no-store`; `sendApiJson` keeps `no-store` as its default.
- Below-the-fold images set `loading="lazy" decoding="async"`. Brand marks, splash art and hero/LCP images stay eager, and `tests/imageLazyLoading.test.js` enforces the split.
- `src/optimisticUi.js` paints a control before the request resolves and restores it on failure. The family task board also mutates its local task/notification state before the PATCH, then reconciles with `refresh()`; a server rejection rolls the state back.
- `supabase/migrations/20261229120000_performance_indexes.sql` carries the composite indexes for the dashboard filters and sort orders. Add a new index there and extend `tests/performanceIndexes.test.js` in the same commit.

## Admin Console (Phase 3: People)

- `admin/server/people.js` owns the read-only People queries. `GET /api/people` searches profiles by name (and email only for sensitive roles) with role tabs and bounded pagination; `GET /api/people/:id` returns the guardian, parent, children, connections, plan, lessons and activity for one person.
- Contact details are role-gated: `super_admin`, `operations` and `safeguarding` see an email; `finance` and `auditor` receive `emailMasked`. Payment history is visible only to `super_admin` and `finance`.
- Parent-created children live in `children`; they appear inside the parent record. Auth-backed learners, parents and tutors come from `profiles`. Do not invent a second people table.
- Every list and person view calls `recordAudit(..., 'admin.view', ...)`. The People screen is read-only; writes and exports belong to a later phase.
- `tests/adminPeople.test.js` covers role filters, search sanitisation, email masking, UUID validation, API wiring and the three People surfaces.

## Admin Console (Phase 4: Learning)

- `admin/server/learning.js` owns the read-only Learning overview. `GET /api/learning?days=1|7|30|90` returns completed lessons, active learners, voice attempts, XP awards, AI conversations, language mix, top learners, recent completions, recent pronunciation scores and recent AI activity.
- Active learners are unique `actor_id` values from `learning.lesson_started`, `learning.lesson_completed` and `learning.voice_attempted`; XP is the sum of the sampled `speech_xp_awards.points`, so label it as a sampled total.
- Transcripts, audio, voice text and AI message bodies are never selected or returned. The Learning surface shows names, languages, scores and counts only.
- The range is bounded to 1, 7, 30 or 90 days; any other value falls back to 7. Every view writes `admin.view` with resource type `learning`.
- `tests/adminLearning.test.js` covers range handling, language aggregation, unique learners, privacy omissions, API wiring and the Learning screen.

## Admin Console (Phase 4: Tutoring & Zoom)

- `admin/server/tutoring.js` owns the read-only Tutoring overview. `GET /api/tutoring?days=1|7|30|90` returns upcoming and completed lessons, live rooms, tutor count, pending connections, confirmed bookings, confirmed Zoom sessions, recent bookings, connection requests, teaching decisions and tutoring activity.
- Meeting rows are projected without `join_url`, `start_url`, `meeting_password`, parent/child emails or learner-visible room secrets. Connection and teaching rows omit every room URL and password. Feedback is counted, never read as text.
- Lesson state is derived from the row: `ended`, `live`, `scheduled` or `waiting`. Do not store a second state column.
- The range is bounded to 1, 7, 30 or 90 days; any other value falls back to 7. Every view writes `admin.view` with resource type `tutoring`.
- `tests/adminTutoring.test.js` covers range handling, lesson state, person projection, room-secret omissions, API wiring and the Tutoring screen.

## Admin Console (Phase 4: Payments)

- `admin/server/payments.js` owns the read-only Payments overview. `GET /api/payments?days=1|7|30|90` returns succeeded, pending and failed payments, active and past-due subscriptions, receipt delivery and confirmed Zoom sessions.
- The route is finance-only: `authenticate(req, ['super_admin', 'finance'])`. The admin navigation hides Payments from every other role, and the screen repeats the restriction if reached directly.
- Revenue is grouped by currency and never summed across currencies. `amount_minor_units` must be formatted with the currency's real fraction digits, including zero-decimal currencies.
- Payment rows, subscription rows and activity never expose Stripe identifiers, checkout session ids, card data, payment-method data or parent emails. Parent identity is name-only.
- The range defaults to 30 days and is bounded to 1, 7, 30 or 90; every view writes `admin.view` with resource type `payments`.
- `tests/adminPayments.test.js` covers range handling, currency grouping, finance-only access, identifier omissions, API wiring and the Payments screen.

## Admin Console (Phase 4: Families)

- `admin/server/families.js` owns the read-only Families overview. `GET /api/families?days=1|7|30|90` returns parents, active parent-created children, task counts, overdue tasks, reward requests and active Family plans.
- Parent and child identity is name-only. Task descriptions, feedback, child bios, learning interests and family emails are never selected or returned.
- Parent-created children come from `children`; family tasks and rewards come from `family_tasks` and `family_reward_requests`. Do not invent a second family table.
- The range is bounded to 1, 7, 30 or 90 days; every view writes `admin.view` with resource type `families`.
- `tests/adminFamilies.test.js` covers range handling, family grouping, private-field omissions, API wiring and the Families screen.

## Admin Console (Phase 4: AI & Voice)

- `admin/server/aiVoice.js` owns the read-only AI and Voice overview. `GET /api/ai-voice?days=1|7|30|90` returns AI conversation and message counts, voice attempts and XP awards, average pronunciation score, language mix, the knowledge review queue and recent activity.
- Message bodies, AI conversation titles, voice transcripts, recordings, audio and emails are never selected or returned. Knowledge titles, categories and review status are the only knowledge content shown.
- The average voice score ignores null scores and is sampled from up to 1,000 voice submissions; label it as sampled when the count exceeds the sample.
- The range is bounded to 1, 7, 30 or 90 days; every view writes `admin.view` with resource type `ai_voice`.
- `tests/adminAiVoice.test.js` covers range handling, score averaging, private-field omissions, API wiring and the AI & Voice screen.

## Admin Console (Phase 5: Security, System Health And Settings)

- `admin/server/security.js` owns `GET /api/security`, restricted to `super_admin` and `auditor`. It returns admin posture, sessions, login failures, privileged actions and security events. Never select or return passwords, tokens, IP hashes, session ids or event metadata.
- `admin/server/system.js` owns `GET /api/system`, restricted to `super_admin`, `operations` and `auditor`. It reports configuration readiness, activity throughput, webhook processing and recent system events. Messages are redacted; metadata is never returned.
- `admin/server/settings.js` owns `GET /api/settings`, restricted to `super_admin`. It is read-only: role matrix, session policy, MFA flags, admin allowlist and environment readiness. Return booleans and public origin values only, never credential values.
- Navigation roles mirror the API: Security & Audit is Super Admin/Auditor, System health is Super Admin/Operations/Auditor, Settings is Super Admin. A role that cannot call the API must not see the navigation item.
- Every Phase 5 view writes `admin.view` with resource types `security`, `system_health` or `settings`.
- TOTP enforcement, retention and exports are not part of this read-only surface; do not imply they are active.

## The Lesson Room Is An Embedded Zoom Meeting

- `/lesson-room?room=<id>` runs the lesson itself. `src/lessonRoom.js` mounts `src/zoomMeetingRoom.js`, which loads the Zoom Meeting SDK (Client View) into the page: the tutor fills the wide stage in the middle and the other faces wait in the vertical rail at the top right (`defaultView: 'speaker'`, dark theme). Nobody is redirected to `zoom.us`, `app.zoom.us/wc` or a second window, and the tutor's **Start the lesson here** button opens this room in the same tab.
- `GET /api/zoom/session` (`/api/dashboard/zoom` behind a rewrite, so no new serverless function) decides the role and returns one short-lived signature. Host: the meeting's `educator_id`, or the `educator_id` on a `lesson_bookings` row. Participant: the learner the meeting names, the invited learner address when the lesson predates their sign-in, or the guardian address the invitation went to. Anything else is refused, including an unrelated tutor. `start_url`, `join_url`, the tutor id and the SDK secret never leave the server.
- Signing lives in `src/server/zoomSdk.js` (`buildZoomMeetingSignature`, HS256 JWT over the meeting number and role). The SDK key is public; the secret is server-only: `ZOOM_MEETING_SDK_KEY` / `ZOOM_MEETING_SDK_SECRET` (fallback `ZOOM_SDK_KEY` / `ZOOM_SDK_SECRET`). Meeting creation still uses the Server-to-Server OAuth client (`ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`).
- Sync the rules in `src/zoomRoom.js`, not in the page: `roomCapabilities` (an observer has no camera, microphone, share or record), `zoomInitOptions`, `zoomJoinOptions`, `zoomAssetUrls` (pinned `https://source.zoom.us/<version>`) and `joinErrorMessage`. `tests/zoomMeetingRoom.test.js` holds them.
- **Screen sharing asks for the whole screen by name.** `zoomInitOptions` sets `sharingType: 'monitor'` (plus `screenShare` and `isSupportSharing`). Zoom captures **window-only** when the meeting's owner turned desktop sharing off — it sends `controls.monitorTypeSurfaces: 'exclude'` and `displaySurface: 'window'` — and skips that branch entirely when a `sharingType` is named. A window that holds the lesson is why a tutor's share came out as the room inside itself. Do not remove the key to "leave the choice open": the open choice is the window path.
- **The dock's native selectors live in `NATIVE_CONTROLS` (`src/zoomRoom.js`) beside the SDK build they target.** Zoom 6.x renders share as the `sharing-entry-button-container` dropdown, so `.footer-button-share` matched nothing and pressing Share opened no menu at all. `pressableControl` refuses a decorative icon in the strict pass (an icon click used to report a share that never started) and keeps it as a second-pass fallback so video and record still answer a renamed build.
- **Zoom's share menu is drawn inside the footer the dock paints out**, so `openShareSheet()` sets `body[data-zoom-share="open"]` and `styles/zoomControlDock.css` brings the footer back until the source is picked, then lifts the dock clear. Without that the menu opened invisibly.
- **A live capture covers the meeting.** `src/zoomScreenShare.js` wraps `navigator.mediaDevices.getDisplayMedia`, so the room knows when a share starts, when Chrome's own "Stop sharing" bar ends it, and when the picker is cancelled — the SDK announces none of it. `body[data-zoom-sharing="on"]` shows `#id-zoom-share-cover`, which is the browser's version of Zoom minimising itself: a shared screen that shows the room shows the room again, forever. The cover sits at `z-index: 2147482999`, over `#zmmtg-root` and under the dock, and it carries **Stop sharing** and **Show the room anyway**. Leaving the room stops the capture, because Chrome's share bar would otherwise follow the tutor to the next page.
- Meetings are created with `auto_recording: 'cloud'` and `waiting_room: false`, so the lesson records itself and the tutor never admits each child and observer by hand. `ZOOM_AUTO_RECORDING=none` is the only way to turn recording off.
- Recording webhooks land in `src/server/zoomRecordingNotices.js`: one `lesson_recording_notices` row per meeting, event and file, `tutoring.recording_started` / `tutoring.recording_completed` in `activity_events`, and an email to `ADMIN_ALERT_EMAIL` (falling back to `SUPPORT_EMAIL`). The migration is `supabase/migrations/20270101120000_lesson_recording_notices.sql`. A database failure is logged and swallowed; the webhook still answers Zoom.
- **Safeguarding watches the lesson.** Creating a lesson emails `ADMIN_ALERT_EMAIL` (falling back to `SUPPORT_EMAIL`) the same room link with `&watch=<token>`. The token is an HMAC over the room and a label signed with `ZOOM_OBSERVER_SECRET`, minted only by `src/server/zoomObserver.js`; it lasts six hours and opens one room. The observer joins straight in, arrives muted, and the room hides Zoom's video control; their signature is participant-only, so the browser cannot promote them.
- **The safeguarding desk is on idilewa.com, not in `admin/`.** `safeguarding.html` (`/safeguarding`) plus `src/safeguardingConsole.js` is the team's surface: live lessons, the family link, and the recording trail. `GET|POST /api/monitor` is a rewrite onto `api/dashboard/[...path].js` (`monitor`), never a new function file. The gate is `src/server/safeguardingAccess.js` — a bearer token **and** an active `admin_users` row with role `super_admin`, `operations`, `safeguarding` or `auditor` — because the desk is an ordinary site page and the browser proves nothing. Every visit writes `safeguarding.overview_viewed` and every watch `safeguarding.lesson_watched` to `admin_audit_log`. The page is `noindex` and is not in public navigation.
- `GET /api/zoom/ready` is the public readiness probe (`src/server/zoomReadiness.js`): booleans plus the pinned SDK version, never a key, a room or an email. It rides the dashboard function behind a `vercel.json` rewrite, and it is how anyone proves from a terminal that a deployment can open a meeting.
- `ZOOM_WEBHOOK_SECRET_KEY` verifies `POST /api/zoom/webhook`; `ZOOM_MEETING_SDK_VERSION` pins the SDK build; `ADMIN_CONSOLE_URL` is the link printed in the emails. All of them need a new deployment to take effect. `docs/zoom-embedded-meeting.md` is the runbook, including the Zoom Marketplace steps.
- The old in-browser room (`src/liveRoomSignaling.js`, `src/lessonRecorder.js`, `src/lessonMedia.js`) is the fallback for a deployment without Meeting SDK credentials. Metered/TURN stays retired: `VITE_TURN_*` is not read, not bundled and must not be re-added.
- **The browser room is also the answer when the meeting cannot run.** `src/lessonRoom.js` checks `zoomRoomSupported` (`src/zoomRoom.js`) before it mounts anything: an in-app browser (a link opened from WhatsApp, Instagram, Facebook or a WebView) and a browser with no WebRTC go straight to the browser room, with a sentence that says why and how to get the full room. `mountZoomRoom` also takes `onUnavailable`, and the meeting hands over on a blocked SDK script (`isSdkLoadFailure`) or an unreachable meeting server, never on a 401 or 403 refusal. `?mode=browser` opens the browser room on purpose, `?mode=zoom` returns to the meeting, and the tutor has **Open the browser room** in the More sheet so one child on a phone cannot hold up a lesson. A page left open across a deploy asks for a bundle name that no longer exists; `recoverStalePage()` reloads once with a fresh URL before it falls back.
- **Screen share must work on every surface.** `zoomInitOptions` names no `sharingType`: Zoom's picker offers the whole screen, a desktop and one window. Pinning it to the monitor narrowed the picker without stopping the room from capturing itself.
- **The share cover follows the capture, not the press.** `src/zoomScreenShare.js` wraps `getDisplayMedia` **and** the legacy `getUserMedia` desktop constraints, and `watchShare()` is installed in `mountZoomRoom` before the SDK script loads — an SDK that caches `getDisplayMedia` while it loads keeps the unwrapped function and never tells the room a share started. The press arms `beginShareGuard()` (no cover, so Zoom's own share menu stays clickable); the cover is raised the moment a capture is detected, which is before the picker hands back a stream. A 500 ms poll for Zoom's stop-share control catches a capture the wrapper never saw. `share.phase` is `arming` → `active` → `dismissed`; `document.body.dataset.zoomSharing` only ever carries `active` or `dismissed`, and `styles/zoomRoom.css` follows it. A phone is never offered a share it cannot start: `canShareScreen` answers `mobile` and the tutor reads `copy.deviceNotice` instead of a dead button.

## Lesson Room Roles, Screen Share Requests And Host Control

- **Three seats, three toolbars.** The tutor is `host`, the child is `learner`, the parent and the safeguarding team are `observer`. `src/zoomControlDock.js` owns every list: `dockControls`, `mobileControls`, `moreItems` and `topActions`. No page builds its own.
- The tutor's bar is the full set — Audio, Video, Breakout rooms, Participants, Chat, React, Share, Host tools, Record, More, End — plus AI Notes, Meeting info and the upgrade offer in the top corner. The upgrade pill is hidden when the account can record, because cloud recording is the paid capability the room can actually observe.
- The child's bar is five controls: Mute, Stop video, Chat, More, Leave. More holds a raised hand and the meeting number. The child has no Participants, React, Breakout, Host tools, Record, Polls, Livestream, Settings, Apps, Whiteboards, Docs or AI Notes, and the Share slot only exists while a tutor request is open (`shareRequested` in `dockControls`). `controlAllowed` refuses `record` for a learner outright, whatever the permission panel says.
- **A child is named with the platform.** `childRoomLabel` (client) and `zoomUserName({ child: true })` (server) append ` · Idilewa Technologies`, capped at 60 characters. A child cannot rename themselves; the rename panel is a tutor panel.
- **Host actions are checked on the server.** Anything that changes what a child may do — `permissions`, `mute-all`, `lower-hands`, `share-request`, `share-stop`, `mute-child`, `video-child`, `remove-child`, `end-all` — goes to `POST /api/zoom/control`, a `vercel.json` rewrite onto `api/dashboard/[...path].js` (`zoom-control`). `src/server/zoomControl.js` re-reads the lesson, runs `resolveLessonAccess`, refuses anyone who is not its tutor with `403`, and broadcasts the event into the room with the service key. `HOST_CONTROL_KINDS` is the allow-list; `buildControlEvent` rebuilds the payload so an invented field cannot travel.
- The room channel is the fallback, never the authority. `fromTutor(event)` drops a host-only event whose author is not the tutor in the room, and `sendControl` reports a `403` instead of pretending it worked. A peer can still write to a public realtime channel; that is why the state that matters is written by the server.
- **The share request is six steps and one file.** `src/zoomShareRequest.js` owns the machine (`idle → asked → sharing`, `asked → declined`, anything → `idle`) and the words. The tutor presses Share → Request child to share screen; the child sees a modal card with Allow sharing and Decline; Allow calls `openShareSheet()` synchronously because the capture picker needs that click; the child reports start and stop so the tutor's strip is true; the tutor can press Stop child sharing at any time, and the child's capture is stopped by the same hook that watches it.
- **The end is a screen, not a disappearance.** A tutor's End ends the lesson for everyone (`end-all`), a child's Leave only leaves, and both land on the peak-end card: "Class ended — great job!", the lesson name and one clear way back to the dashboard. A removed child is told plainly what happened.
- Both people see the recording light (`zrd-rec`), because a recorded lesson must say so on the child's screen.
- **What the room cannot do, it says.** Breakout rooms, the waiting room, locking the meeting, live captions, polls, apps and livestreaming live in the Zoom account, not in the Meeting SDK's Client View, and each button answers with that sentence instead of failing silently. "A child cannot unmute after the tutor muted them" is enforced by the room's own controls and the `unmuteSelf` permission; the Meeting SDK exposes no meeting-level unmute lock, so a child who opens Zoom's own panel can still unmute — say so rather than claiming otherwise.
- The lesson log (tutor, child, start, end, duration) is the Zoom webhook's: `zoomWebhook.js` writes the start and end into `activity_events`, which is the same record the admin console reads. Do not add a second meeting table for it.
- `tests/zoomControlDock.test.js`, `tests/zoomShareRequest.test.js`, `tests/zoomControlEndpoint.test.js`, `tests/zoomMeetingRoom.test.js` and `tests/zoomEmbeddedWiring.test.js` hold these rules.
- No `Cross-Origin-Embedder-Policy` is set, so the SDK runs without `SharedArrayBuffer`. Anything that needs a new Zoom origin (script, style, socket, frame) must be added to the Content Security Policy in `vercel.json`; `tests/zoomEmbeddedWiring.test.js` checks the three that exist.

## The Lesson Room Toolbar

The embedded Meeting SDK draws the meeting but not the toolbar, so the room builds its own and owes every button an action.

- `src/zoomControlDock.js` is the data: `DOCK_CONTROLS` (Audio, Video, Breakout rooms, Participants, Chat, React, Share, Host tools, Record, More, End), `MORE_ITEMS` (Raise hand, Participants, Start share, Record, Show captions, My notes, Whiteboards, Polls and quizzes, Docs, Apps, Livestream, Disconnect audio, Meeting info, Settings), `HOST_TOOL_SECTIONS`, `REACTIONS`, `PERMISSION_KEYS` and the three roles `host`/`learner`/`observer`. A control is added there, never in a page.
- The phone bar is the five slots a thumb reaches (`mobileControls`): Mute, Stop video, Chat, More, Leave. Everything else lives in the More sheet on a phone and on the bar on a desktop. One bar serves both: CSS hides the slots without `data-mobile` below 759px and swaps the label pair (`Audio`/`Mute`, `End`/`Leave`).
- `src/zoomDockUi.js` is the markup (stroked SVG at 1.75px, both labels, the panels, the sheet); `styles/zoomControlDock.css` is the dark chrome; `src/zoomMeetingRoom.js` mounts it on the join success path and owns the Zoom calls.
- **A button is never dead.** Where Zoom keeps the setting in the account (breakout rooms, waiting room, lock meeting, captions, apps, polls, whiteboards, docs, livestream, disconnect audio) the control still appears and a tap answers with a sentence from `noticeFor`. That is the same rule the fallback room uses for a browser without screen capture.
- **The dock replaces Zoom's footer.** `body[data-zoom-dock="on"]` paints it out and stops it taking taps, but it stays in the document: video, share and record press Zoom's own controls through `pressNative`, because the SDK exposes no API for them. Mute is `ZoomMtg.mute`; mute-all is `ZoomMtg.muteAll`. Never `display: none` the footer.
- **The room has its own channel.** `src/zoomRoomChannel.js` opens the Supabase Realtime channel `lesson-room:<id>` for chat, reactions, raised hands and permissions. `parseRoomEvent` normalises and caps everything that arrives, invisible characters and unknown kinds included. A provider outage leaves the meeting running and the chat says it is offline.
- **The tutor's panel reaches the learner.** `HOST_TOOL_SECTIONS` participant permissions gate the learner's dock through `controlAllowed`: unmute self, start video, chat, rename self, share, recording, my notes, captions and apps. `Turn all off` closes all nine. `recording` starts **off**, because a child may not record a lesson; every other seat starts open. The host and the observer are never slowed down by the panel.
- The observer keeps Participants, Chat, React, More and Leave and nothing else, matching `roomCapabilities`.
- `tests/zoomControlDock.test.js` holds the control lists, the permission gates, the event sanitiser, the participant sort, the 44px tap targets, the transform/opacity-only keyframes and the footer hand-off. Changing a list means changing that test in the same commit.

## Shipping To Production

`main` is the only deploy branch. Vercel builds every push to it and points `idilewa.com` at the result — project `idilewa`, team `idilewa1`, `prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7`. There is no GitHub Pages or Netlify deploy for the domain; the Cloudflare Workers and Netlify integrations build but do not serve it.

Read the deployment, not the check mark. The `Vercel – idilewa` check on pull requests is red for an infrastructure reason (`BUILD_FAILED: Resource provisioning failed` on previews), and the check suite on `main` can sit at `queued` for an hour after the production build has already finished. Confirm a deploy through the API instead:

```bash
curl -s -H "Authorization: Bearer $VERCEL_OPENHANDS_TOKEN" \
  "https://api.vercel.com/v6/deployments?projectId=prj_5fqiqzVLmDyVhIiieubEKiJJ7Tj7&teamId=team_jzWxJAvAEblhtwFiugbn6pYA&limit=3"
```

Asset hashes are not a deploy check either: Vercel injects `VITE_*` and observability env vars at build time, so a production chunk never matches a local `vite build` byte for byte. Compare content instead — CSS is env-free, so `md5sum dist/assets/index-*.css` must equal the live file, and route strings in the JS chunk must count the same. `app-shared-*.js` is the shared chunk; the portal menu and the gate live in `app-*.js` and `index-*.js`, so grep those two.

Stacked pull requests cannot be squash-merged one after another: the first squash rewrites the parent commit and the next PR reports conflicts. Merge the bottom PR, then rebase the next branch onto the new `main` and force-push before merging it. When GitHub auto-closes a PR because its base branch was deleted, reopen the work as a fresh PR against `main` rather than retargeting.

## Admin Console (Phase 1)

- The private admin console is a separate app in `admin/` and must be deployed as its own Vercel project at `admin.idilewa.com`. It is never linked from, imported by, or built into idilewa.com.
- `admin/README.md` owns the deployment, environment and bootstrap instructions. The first Super Admin is created with `admin/scripts/bootstrap-admin.mjs`; passwords are never committed.
- Phase 1 owns `admin_users`, `admin_sessions`, `admin_login_attempts`, `activity_events`, `system_events` and `admin_audit_log` in `supabase/migrations/20261229130000_admin_console_foundation.sql`. All are service-role only; activity and audit tables reject UPDATE and DELETE.
- Admin sessions are opaque server-side rows plus a signed HttpOnly cookie. The browser never receives `SUPABASE_SERVICE_ROLE_KEY`.
- `tests/adminConsoleFoundation.test.js` and `tests/adminIsolation.test.js` enforce the schema, roles, event taxonomy, audit writes and public-build isolation. Do not add an admin route or link to the public app.

## Admin Console (Phase 2: activity instrumentation)

- `src/server/activityEvents.js` is the only writer for `activity_events`. It owns the event allow-list, metadata sanitising, hashed IP storage and the `dedupe_key` rule. The admin console keeps its own `EVENT_TYPES`; `tests/activityEvents.test.js` fails if the two lists drift apart.
- Activity is an observability side effect. `recordActivityEvent` catches an insert failure, so a missing migration or a database blip never fails a lesson, dashboard, Zoom webhook or payment. Do not make it throw into a product handler.
- Server handlers record the events they have already proved: `child.dashboard_view` / `adult.dashboard_view` in `dashboardChild.js`, `parent.dashboard_view` in `dashboardParent.js`, `tutor.dashboard_view` and `tutoring.lesson_created` in `dashboardEducator.js`, Zoom start/end in `zoomWebhook.js`, and checkout/succeeded/failed/subscription events in `billing.js`.
- The browser only records what it owns: `auth.signin`, `auth.signup`, `auth.signout`, `learning.lesson_started`, `learning.lesson_completed` and `learning.voice_attempted`. It posts through `sendActivityEvent` in `src/supabaseClient.js` to `/api/dashboard/activity`, which re-checks the bearer token and the account role. Never accept a dashboard, payment or Zoom event from the browser.
- `/api/dashboard/activity` is a handler inside the existing dashboard serverless function, not a new file, because the Hobby plan allows twelve functions. The route proves identity with `requireAuthenticatedProfile`.
- Client metadata is a short allow-list (`lessonId`, `lessonType`, `language`, `level`, `score`, `durationMs`, `passed`, `method`, `type`, `role`). Emails, tokens, transcripts, audio, meeting links, passwords and message bodies are dropped before insert.
- Replayed Stripe and Zoom deliveries use `dedupe_key` with a unique partial index. A duplicate key is treated as already recorded; the original row is kept. `supabase/migrations/20261229140000_activity_event_dedupe.sql` adds the column safely to a database where the Phase 1 foundation migration has already run.
- `tests/activityEvents.test.js`, `tests/activityHandler.test.js`, `tests/activityClient.test.js` and `tests/activityInstrumentation.test.js` cover the taxonomy, privacy filter, fail-open behaviour, endpoint wiring and each instrumented surface.

## The Heritage Library Page

`heritage-library.html` (`/heritage-library`) is the Heritage Library V22.0 catalogue: a full-width hero photograph, the summary card (`V22.0 · 21 Books · 164 Chapters · 512 Passages` and `21 · Catalogue`), the five age groups, the "Choose a reading adventure" language filter and 21 book cards with favourites, language pills and "Read now". It is a standalone page, so it is listed in `standalonePages` (`src/standaloneAppRoutes.js`) and loads `design-system.css` plus the shared layers and `styles/heritage-library.css`, never `styles.css`, `dashboardSkin.css` or `app.js`. The old `app.js` renderer (`src/heritageLibrary.js`, `src/heritageLibrary.css`, `src/heritageLibraryData.js` and `public/assets/heritage-library/`) is removed; `/heritage-library` links in the app shell leave the shell through `navigate()`.

- `src/heritageLibraryCatalog.js` owns the data and the filtering: `AGE_GROUPS`, `LANGUAGES`, `BOOKS`, `heritageTotals`, `ageBookCounts`, `filterHeritageBooks`, `readingFor`, `statsLine`, `bookMetaLabel` and `languageCodeFor`. A page must not keep a parallel book list.
- `src/heritageLibraryPage.js` renders the age cards, book grid, language filter, favourites and one `<dialog>` reader from the catalogue. Favourites live in `localStorage` under `idilewa-heritage-favourites`; the reader's language comes from `idilewa-site-language` / `idilewa-app-language` and falls back to English when a book has no passage in that language.
- Every card maps to an existing high-quality `/assets/aistudio/` photograph with sentence-case alt text. Do not reintroduce the old `public/assets/heritage-library/` thumbnails.
- "Explore the library" filters the catalogue to that age group and scrolls to the reading section; clicking the selected age again clears it. The "21 · Catalogue" link resets both filters.
- The page opens with the shared catalogue header and an `<h1>` on the hero photograph (`lib-hero-copy`: "Stories that carry our heritage forward."). Before that it had no header and no `h1`, which is why it did not look like the rest of the site. Below 760px the copy sits under the picture instead of on it.
- The age row is `repeat(auto-fit, minmax(150px, 1fr))`, so all five cards are the same width; the old `lib-age--wide` rule that stretched Ages 16+ across the row is gone. Titles reserve two lines so the counts and buttons line up.
- `tests/heritageLibrary.test.js` holds the V22.0 totals, age counts, filters, reader language rules, image checks, breakpoints and the removal of the old page.

## The AI Conversation Page

`ai-conversation.html` (`/ai-conversation`) is a full-screen chat surface, not a scrolling page. Its styles live in the `AI Conversation` block of `styles.css` (around line 12300); there is no separate stylesheet.

- The canvas is off-white (`#FAFAF9`) with white glass panels over a faint forest-and-clay radial wash. The old green page (`#e8f7ee`) and the dotted green guide card are gone; do not bring a colour back onto the page background — the guide's photograph carries it.
- One breakpoint set does the work: a single column below 620px, a centred 960px card from 620px, and the two-column rail + thread workspace from 1024px (`grid-template-areas`). The page is `height: 100svh` and its own scroll containers (`.aichat-scroll`, `.aichat-thread` on desktop) own overflow, so the document never scrolls.
- `body[data-page="ai-conversation"]` hides the shared footer by class (`#about-footer`, `footer.idilewa-site-footer`) as well as `.site-footer`; without it the marketing footer rendered under a 100svh app and the whole page scrolled.
- The learning-credit pill renders inside the header (`[data-credits-meter-host]` → `.aichat-credits`) because `src/creditsExperience.js` only lifts a floating pill above `.app-tabbar`, and this page has its own tab bar. `syncCreditsMeterPlacement()` moves it after every render; the floating fallback still applies on every other page.
- The floating help bubble is hidden here (`.id-support-launcher`), because it landed on the composer or the newest message. Support opens from the settings panel (`data-action="aichat-help"` clicks the launcher), so the assistant is one tap from the header.
- `tests/aiConversation.test.js` reads the first `body[data-page="ai-conversation"]` block, so it must keep `min-height: 100svh` and must not set `overflow: hidden`. The same file holds the routes, guide card, thread, composer and tab assertions.
