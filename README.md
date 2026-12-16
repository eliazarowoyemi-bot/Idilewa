# Idilewa — Preserving African Culture. Promoting Technology.

A family- and community-centered web application for African language learning, oral traditions, cultural storytelling, and K–8 indigenous coding and STEM.

---

## 1. Product Purpose & Philosophy

Idilewa connects language acquisition with oral memory, listening, cultural context, and future-facing technology education.
Culture is treated as **living knowledge carried by people** across generations—not as static decoration.

The experience unifies:
- **Language Discovery:** Foundation learning for Yorùbá, Igbo, Hausa, and Kiswahili, alongside planned paths for Twi, Wolof, isiZulu, and Fulfulde.
- **African Voice Trainer & Sound Studio:** 60 structured lessons across Beginner, Intermediate, and Advanced tiers, Do-Re-Mi tone melodies, and phonetic visualizers.
- **Living Oral Traditions:** Òwe (proverbs), Oríkì (praise poetry & remembrance), Ifá educational overviews, and cultural introductions.
- **Code for Kids (K–8 STEM):** Age-banded lessons, interactive coding activities, and playable games with African-language instruction.
- **Family & Educator Stewardship:** Parent/guardian consent demonstrations and tutor discovery with privacy-conscious safeguarding.

---

## 2. Design System & Tokens

The visual identity is warm, calm, editorial, and rooted in nature. It strictly adheres to the project's designated design tokens:

| Token Name | Hex Code | Role & Usage |
| :--- | :--- | :--- |
| **Forest Green** | `#1B4332` | Primary actions, active navigation, and key headings |
| **Forest Hover** | `#122E22` | Hover/pressed primary actions |
| **Leaf Green** | `#2D8A4E` | Accent icons, active markers, and highlights |
| **Ink** | `#112A20` | High-contrast headings and body text |
| **Muted Green** | `#4A5D54` | Supporting copy |
| **Sage** | `#DCE8DC` / `#C8DEC9` | Homepage hero gradient and calm surfaces |
| **Off-White** | `#F9FAF8` | Shared page canvas |
| **Soft Border** | `#E2E8E4` | Card, control, and divider borders |

- **Typography:** Locally bundled Plus Jakarta Sans Variable with system sans fallbacks; use 400–800 weights.
- **Layout:** `1280px` maximum content width, `20px` card radius, pill-shaped controls, and a consistent `20px` card-grid gap.
- **Header:** An 80px desktop header with active indicators; compact menu at tablet widths and a four-destination bottom bar on mobile.
- **Responsive layouts:** Four-column desktop, two-column tablet, and one-column mobile learning grids; native detail appears in [DESIGN.md](./DESIGN.md) and [NAVIGATION.md](./NAVIGATION.md).

---

## 3. 3D Engine & Interactive Scroll Experience

The application incorporates a restrained, performant Three.js 3D engine integrated directly into the live application runtime (`src/threeScene.js`):

1. **Family Living View homepage hero:**
   - Shows the family learning together as the single homepage hero visual.
   - Includes interactive language-greeting and story hotspots.
2. **Scroll-Driven 5-Pillar Visual Journey:**
   - Landing page visual timeline smoothly transitioning across:
     - **Pillar 01 (Èdè):** Language & Everyday Speech
     - **Pillar 02 (Ohùn):** Voice & Tonal Melody Studio
     - **Pillar 03 (Òwe & Oríkì):** Oral Traditions & Attributed Wisdom
     - **Pillar 04 (Koodu):** Indigenous STEM & Code for Kids
3. **Route 3D Stages:**
   - **Coding (`#/coding`):** 3D Yoruba Hologram Matrix Cube & Rotating Glyphs (`init3DCodingCanvas`).
   - **Oral traditions (`#/oral`):** cultural context, proverbs, and praise poetry.
   - **Auth & Consent (`#/parent-login`, `#/consent`):** 3D Sacred Shield & Gateway Key (`init3DAuthCanvas`).
   - **Audio Studio (`#/trainer`):** 3D Waveform Audio Visualizer (`init3DAudioVisualizer`).
4. **Interactive 3D Perspective Card Tilt (`init3DTiltEngine`):**
   - Dynamic 3D depth and radial light glare on cards during mouse hover.
5. **Accessibility & Fallbacks:**
   - **WebGL Fallback:** If WebGL is unavailable or fails, gracefully displays an accessible cultural fallback card (`.webgl-fallback-stage`).
   - **prefers-reduced-motion:** Fully respects user motion preferences. Disables continuous spin loops, eliminates hover tilts, and renders static 3D models with instant transitions.

---

## 4. Architecture & Module Integration

The application is bundled with Vite as an ES module web application:

- **`app.js`:** Central routing, state management, UI rendering, event delegation, and module coordinator.
- **`src/threeScene.js`:** Three.js 3D scene engine, orbit controls, audio visualizer, card tilt engine, and WebGL fallbacks.
- **`src/translationEngine.js`:** Multi-language dictionary, word lexicons, and Web Audio API tone pitch synthesizer (`playTonePitch` for Dò-Re-Mí).
- **`src/plotweaverClient.js` and `api/plotweaver/[...path].js`:** Browser client and server-side proxy for Plotweaver speech, voice discovery/cloning, translation, and transcription; the API key stays on the server.
- **`src/aiChatClient.js`, `src/aiConversationLanguages.js`, `api/ai/[...path].js` and `src/server/aiConversationHandler.js`:** AI Conversation sends messages and short history to a server-side Gemini or Ollama provider for Yorùbá, Igbo, Hausa, Kiswahili and Nigerian Pidgin; provider keys never reach the browser. Gemini is the default, and production deployments switch loopback Ollama hosts to Gemini (which requires a configured `GEMINI_API_KEY`). Supabase stores owner-scoped chats; approved, source-attributed language notes are retrieved by language. Plotweaver handles supported speech and transcription, and reply translation goes to its translations service.
- **Sitewide AI support assistant:** `src/standaloneAppRoutes.js` adds the floating assistant to the homepage and interactive HTML routes. It retrieves matching Help Centre entries from `src/faqKnowledge.js` and curated public-page summaries from `src/supportAssistantKnowledge.js`, then sends the question and short in-memory conversation history to the server-side Gemini endpoint. The response includes relevant internal page links. Support messages are rate-limited and are not saved by Idilewa. The widget links to the Privacy page, which explains Gemini processing and advises visitors not to share passwords or private details. The curated index is maintained source content, not a guarantee of perfect answers.
- **`src/server/aiKnowledgeHandler.js`:** Educators can submit attributed language notes, list notes awaiting review, and approve or reject notes through the `/api/ai/knowledge` endpoint. Submissions are pending by default; a different educator must review them before the chat service can retrieve them.
- **`src/yorubaCodeEngine.js`:** *ÈdèKoodu* Yoruba coding keywords, curriculum lessons, transpiler, turtle graphics canvas, and safe sandbox executor (`executeYorubaCode`).
- **Kids Arcade games:** Turbo Racers and Balloon Ludo are integrated into the Code Playground game directory and selector; the legacy `/kids.html` route redirects to that shared catalogue. Completed results use the existing owner-scoped `progress` table for signed-in learners; guests use browser-local progress. Only score, outcome, language and difficulty are saved, never player names. If a signed-in save fails, the app reports the error without interrupting the game.
- **`src/vowelsConsonantsData.js`:** Yoruba oral vowels, nasal vowels, consonants, and tone pitch reference guides with interactive soundboard.
- **`src/supabaseClient.js`:** Supabase authentication and database persistence layer with local browser storage offline-first fallback.
- **`styles.css`:** Curated design tokens, responsive breakpoints, typography, 3D scroll animations, and accessibility styles.

### Family portal

Parent sign-up and sign-in remain available at `parents.html`. The parent dashboard at `parent-dashboard.html` remains a local-only prototype. `/family-tasks` now uses existing Supabase-authenticated parent, guardian-linked child, and adult accounts; task and reward changes go through the role-checked Vercel API and Supabase Postgres. Its alarm and notification tables are private to the server, while the authenticated notification inbox is available to its recipient through Supabase Realtime. Web Push delivery and minute-level alarm scheduling use Vercel server functions plus Supabase `pg_cron`, `pg_net`, and Vault; they require server-only `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `FAMILY_TASK_CRON_SECRET` settings, with the same cron secret in Supabase Vault. No Firebase project is required. The service worker caches the family-task app shell and static assets, and IndexedDB keeps a per-account read-only snapshot for offline viewing; task writes pause until reconnect. Browser system notification sounds are controlled by the device; custom tones play only while the page is open.

## 5. Page & Route Inventory

The HTML entries declared in the active `vite.config.js` are supported:

| Group | Route | Purpose & Key Features |
| :--- | :--- | :--- |
| **Home & Discovery** | `#/index` (`index.html`) | Story-led landing page with an app preview and direct links to language and culture learning. |
| | `#/languages` (`languages.html`) | Primary paths (Yorùbá, Igbo, Hausa, Swahili) + growing paths + interactive soundboard. |
| | `#/course` (`course.html`) | Language course tracks (3 levels, 4 modules per level, 5 lessons per module). |
| | `#/lesson` (`lesson.html`) | Focused lesson practice, prompts, answer validation, and progress rewards. |
| | `/onboarding.html` | Functional first-visit flow: 2.6-second splash, welcome, role selection, account setup, and child home, learning, culture, and profile screens. First-time root visitors enter the flow; signed-in visitors go to their role dashboard. |
| | `/kids.html` | Legacy redirect to the shared Code Playground game catalogue. |
| **Code & STEM** | `creative-studio.html` | Offline Creative Studio for drawing, toon creation, 3D scenes, animation, and stories. The existing Code Playground and games remain at `/?view=codeLab`. |
| | `/mathematics-champions.html` | Standalone mathematics learning experience with language and difficulty controls, a fraction lab, and locally saved progress. |
| | `/educator-portal.html` | Live tutor workspace for approved educators: learner connections, progress, Zoom lessons, and profile settings, all backed by Supabase. Sign-in is at `/tutor-login.html`. |
| | `/learner-portal.html` | Live learner workspace for child accounts: approved tutors, connection requests, lessons, live classroom, and learning progress, all backed by Supabase. Sign-in is at `/learner-login.html`. |
| | `/guardian-connection.html` | Guardian decision page for a tutor request a learner started. The emailed link opens this page, and approving releases the request to the tutor. |
| | `/educator-portal.html` | Existing educator portal with invitation sign-in, guardian-approved learner connections, lessons, messages, profile, availability, and settings. |
| | `#/profile` (`profile.html`) | Learner progress dashboard with supported signed-in lesson and game completion sync; guest progress stays in browser storage. |
| | `#/parent-login` (`parents.html`) | Family authentication for parents and guardians; `#/parent-signup` creates a parent account. `#/login` and `login.html` now redirect here. |
| | `/parent-dashboard.html` (`#/parent-dashboard`) | Parent dashboard demo with sample data stored in browser-local storage; it is not connected to family accounts. |
| | `/family-tasks` | Authenticated family tasks, rewards, scheduled reminders, notifications, and offline read-only recovery. |
| | `#/pricing` (`pricing.html`) | Preview family/explorer plans; explicitly non-billing demonstration. |
| **Voice & Speech** | `#/trainer` (`trainer.html`) | Voice African Language Trainer: 6 languages, 60 audio lessons, Do-Re-Mi soundboard, 3D visualizer. |
| | `#/voice_lessons` (`voice_lessons.html`) | Voice Trainer studio with age-adaptive lessons, speaking practice, and Plotweaver speech tools. |
| | `#/voices` (`voices.html`) | Sample greeting library for Yorùbá, Igbo, Hausa, and Swahili with Plotweaver speech audio where supported. |
| | `#/voice-translation`, `#/voice-text-to-speech`, `#/voice-speech-to-text`, `#/voice-cloning` | Dedicated Plotweaver-backed language tools linked from the homepage. |
| **Culture & Oral Traditions** | `#/oral` (`oral.html`) | Oral traditions gateway introducing Oríkì, Òwe, spoken word, and song. |
| | `#/oral` (`oral.html`) | Oral traditions gateway (Oríkì, Òwe, spoken word, and song). |
| | `#/oral_genre` (`oral_genre.html`) | Guided genre index linking attribution, speaker context, and consent. |
| | `#/oriki` (`oriki.html`) | Yorùbá praise poetry & remembrance, exploring rhythm, speaker, and permission. |
| | `#/owe` (`owe.html`) | Proverb gateway: original text, translations, stories, and reflection journey. |
| | `#/owe_add` (`owe_add.html`) | Proverb contributions save privately to the signed-in account; guest contributions stay on the current device and are never published automatically. |
| | `#/owe_detail` (`owe_detail.html`) | Proverb breakdown for *“Sùúrù ni baba ìwà”* (noted as one common rendering). |
| | `#/owe_story` (`owe_story.html`) | Educational classroom story about Dami & the okra seed (explicitly not a traditional folktale). |
| | `#/owe_reflection` (`owe_reflection.html`) | Personal reflection step with explicit privacy notice. |
| | `#/keepers` (`keepers.html`) | Culture keepers page foregrounding attribution, privacy, and community agency. |
| **Community & Safety**| `#/about` (`about.html`) | Origin story and philosophy of Idilewa. |
| | `#/connect_teachers` (`connect_teachers.html`)| Sample tutor directory requiring parent-approved code (demo-only, no live bookings). |
| | `#/connect_students` (`connect_students.html`)| Tutor-facing view for sample student assignments with guardian verification. |
| | `#/consent` (`consent.html`) | Guardian consent demonstration issuing local verification codes with safety disclosures. |

---

## 6. Prototype Boundaries & Safeguarding Disclosures

To ensure transparency and protect learner privacy:
1. **Speech & Fluency:** Plotweaver provides text-to-speech and supported-language transcription. Transcription returns recognized text only; it does not evaluate pronunciation, tone, or fluency. Provider language coverage differs by service, so the interface loads available languages and does not promise support for every African language in every feature.
2. **AI Conversation:** Open-ended replies use Gemini by default or local Ollama Desktop when `AI_PROVIDER=ollama` is selected. Local Ollama uses `http://localhost:11434` and the `llama3.2` model by default; it does not require a cloud API key. In production, loopback Ollama hosts select Gemini instead, so the remote deployment never tries to reach the developer's localhost; this requires `GEMINI_API_KEY`. Unsupported providers and unavailable non-loopback Ollama hosts return explicit errors rather than fabricated replies. Plotweaver remains the speech and transcription provider, and reply translation is sent to its translations service, which must be enabled for the API key. Conversations are stored only for authenticated users; anonymous chats remain in the current page session. Approved knowledge notes are language-filtered and source-attributed. The included sample JSONL examples are synthetic and require human review; no model fine-tuning has been performed. Do not enter personal or identifying information.
3. **Authentication & Data Storage:** Sign-up, email-code verification, sign-in and sign-out use Supabase Auth when configured. Authenticated AI conversation history and proverb contributions are owner-scoped by Supabase row-level security; proverb contributions are not published automatically. Supported lesson, game and milestone completions sync for signed-in learners. Guest progress and personal reflections remain browser-local, and not every code or voice interaction is connected to remote storage.
4. **Child Safeguarding & Consent:** Child sign-up requires a guardian email approval request and one-time code through the Vercel API. The educator path requires a server-verified, single-use invitation. Both paths remain unavailable until their database migration and server email settings are configured. This workflow does not replace legal identity verification or educator background checks; live tutoring remains disabled pending verified educators and safeguarding review.
5. **Payments & Subscriptions:** Premium is $49 monthly or $490 yearly; Family is $29 monthly or $290 yearly. Subscriptions are charged in USD through the embedded Stripe Payment Element. Production checkout and guardian email flows require their Stripe, webhook, and Brevo configuration.
6. **Cultural Attribution:** Proverbs, Oríkì, and Ifá introductions are educational overviews and explicitly emphasize community permission, speaker context, and oral attribution.
7. **Sitewide AI Support:** The floating assistant sends questions and short conversation history to Gemini through `/api/ai/conversation`. It retrieves relevant public-page summaries and Help Centre entries, links back to source pages, rate-limits requests, and does not persist support conversations. The Privacy page explains Gemini processing and advises visitors not to share passwords or private details. AI replies can be incomplete or incorrect, and the page links should be checked for current product details.

---

## 7. Running & Building Locally

### Prerequisites
- Node.js (v18+)
- npm

### Installation
```bash
npm install
```

### Local Development Server
```bash
npm run dev
```
Open `http://localhost:5173` in your browser.

### Multi-Page Production Build
```bash
npm run build
```
Vite bundles the configured HTML entry points and compiles assets to the `dist/` directory.

### IDE and authentication services

The Creative Studio uses the supplied offline-first page for drawing, toon creation, 3D scene building, animation, and storytelling. Projects remain in the learner's browser and can be exported or imported as files; the Studio does not send project data to a backend. The existing Code Playground and game collection remain available at `/?view=codeLab`.

Configure these values in `.env.local` for the Vite client and in the deployment environment settings:

```dotenv
VITE_CONVEX_URL=https://your-deployment.convex.cloud
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
PLOTWEAVER_API_KEY=your-plotweaver-api-key
AI_PROVIDER=ollama
GEMINI_API_KEY=your-google-ai-studio-api-key
GEMINI_MODEL=gemini-3-flash-preview
GEMINI_FALLBACK_MODELS=gemini-flash-lite-latest,gemini-3.5-flash
GEMINI_EMBEDDING_MODEL=text-embedding-004
OLLAMA_HOST=http://localhost:11434
OLLAMA_MODEL=llama3.2
AI_RATE_LIMIT_HMAC_KEY=generate-a-random-secret-of-at-least-32-characters
JUDGE0_URL=https://your-private-judge0-service.example
JUDGE0_AUTH_TOKEN=your-private-runner-token
CANVA_CLIENT_ID=your-canva-client-id
CANVA_CLIENT_SECRET=your-canva-client-secret
CANVA_REDIRECT_URI=https://www.idilewa.com/api/canva/callback
```

`VITE_CONVEX_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are public client configuration, not secrets. `PLOTWEAVER_API_KEY`, `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN`, and `CANVA_CLIENT_SECRET` are server-side configuration; never give them a `VITE_` prefix or place them in browser code. For Canva Connect, add `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET`, and `CANVA_REDIRECT_URI` to Vercel, register the redirect URI exactly in the Canva developer app, and enable `asset:read`, `asset:write`, and `design:content:write`. The Canva button remains unavailable until those server variables are configured. The client forwards the current Supabase access token to Convex and refreshes it when required. `convex/auth.config.ts` configures Convex to verify Idilewa Supabase tokens using the Supabase JWKS endpoint and ES256 signing key; do not copy a private JWT signing key into the app. For existing deployments, `SUPABASE_PUBLIC_URL` and `SUPABASE_ANON_KEY` are also supported by the Supabase client. Keep Judge0 private and configure execution time and memory limits.

Create a Gemini API key at <https://aistudio.google.com/apikey> and set `GEMINI_API_KEY` in the server environment. `GEMINI_MODEL` is optional (it defaults to `gemini-3-flash-preview`, the model the current API key has verified in production) and `GEMINI_EMBEDDING_MODEL=text-embedding-004` adds semantic knowledge search. If the primary model is retired (`404`), overloaded (`503`), or errors (`500`), the provider retries the ordered list in `GEMINI_FALLBACK_MODELS` (defaults to `gemini-flash-lite-latest,gemini-3.5-flash`) before failing. For local Ollama Desktop, set `AI_PROVIDER=ollama`, `OLLAMA_HOST=http://localhost:11434`, and `OLLAMA_MODEL=llama3.2`; install that model with `ollama pull llama3.2` if needed. No Ollama Cloud key is used. Because the API call is server-side, Ollama Desktop must be running on the same computer as the local API server; a remote Vercel deployment cannot reach your PC's localhost. `AI_PROVIDER=gemini` remains the code default and preserves existing Gemini calls when Ollama is not selected. A Plotweaver API key only enables its documented speech, transcription, and translation services and is not an AI chat model. Apply the migration in `supabase/migrations/20261110000000_ai_conversation.sql` before enabling conversation persistence, knowledge retrieval, and rate limits. Educator-added language knowledge starts as pending review; only approved notes are retrieved. Run `npm run validate:ai-data` to validate the five JSONL datasets before preparing any future fine-tuning. These starter examples are not a reviewed corpus and are not used to fine-tune the runtime model.

Run `npx convex dev` in one terminal to deploy Convex functions and auth configuration to the configured development deployment, then run `npm run dev` in another terminal for the Vite app. The `convex/auth.whoami` query can be used to verify that a Supabase session is recognized by Convex. This auth bridge does not itself migrate Supabase tables or the existing Vercel API routes; keep those services active until their Convex replacements and data migration are separately implemented and validated.

The production canonical site is `https://www.idilewa.com`. The Vercel project redirects its apex and stable Vercel aliases to this hostname; use the DNS records shown in the Vercel domain settings for both `idilewa.com` and `www.idilewa.com`.

Use `vercel dev` to exercise the Vercel API routes locally; plain `npm run dev` serves the Vite front end and does not provide `/api/code/*`. GitHub Pages can host the static front end, but not these API routes, so compiler languages and configured Supabase sign-in require the Vercel deployment. Treat GitHub Pages as a static preview unless its workflow is intentionally migrated.

### Supabase account setup and operations

The migration files in this repository are not proof that a remote database has been provisioned. In the intended Supabase project, link the repository and apply pending migrations in order:

1. `supabase/migrations/20261016000000_initial_schema.sql` (base tables and owner-only profile access).
2. `supabase/migrations/20261016010000_guardian_consent.sql` (guardian approval and child account checks).
3. `supabase/migrations/20261017000000_account_security_and_educator_invites.sql` (role protection and one-time educator invitations).
4. `supabase/migrations/20261018000000_role_dashboards_and_teacher_consent.sql` (role dashboards and teacher consent).
5. `supabase/migrations/20261020000000_expire_educator_connection_requests.sql` (educator connection request expiry).
6. `supabase/migrations/20261021000000_auth_email_code_rate_limits.sql` (authentication email-code rate limits).
7. `supabase/migrations/20261110000000_ai_conversation.sql` (AI conversation persistence).
8. `supabase/migrations/20261111000000_educator_google_signup.sql` (Google educator registration and its rate limits).
9. `supabase/migrations/20261118210000_private_proverb_contributions.sql` (supported proverb languages and private, unapproved account submissions).
10. `supabase/migrations/20261119000000_parent_managed_children_billing.sql` (parent-managed learner profiles and subscription history).
11. `supabase/migrations/20261126141500_open_educator_registration.sql` (open educator registration and secure Google role promotion).
12. `supabase/migrations/20261202100000_zoom_session_bookings.sql` (reserved tutor session booking).
13. `supabase/migrations/20261202130000_usd_embedded_checkout.sql` (USD minor units and embedded Stripe checkout).

Run `supabase link --project-ref <project-ref>` and `supabase db push --linked` after verifying the target project. Do not enable account registration until the migrations complete successfully; deployment does not apply database migrations. Never test account creation against production with an unowned test address.

Enable Supabase email confirmation, configure the branded confirmation template to use `{{ .ConfirmationURL }}`, and allow `https://www.idilewa.com/auth-callback.html` in Auth redirect settings. Set the minimum password length to 12 in the Supabase Auth password policy. The app enforces 12–128 characters plus uppercase, lowercase, number and symbol at sign-up and password recovery; existing sign-in passwords are not blocked by that client-side minimum. Adults sign in with email and password; password recovery uses a Supabase recovery email link. Account roles are checked against the private profile after authentication. The homepage remains available to visitors who are not signed in; signing in is only needed to sync account progress across devices. Actual inbox delivery depends on the Supabase SMTP/provider configuration and must be tested using a mailbox you control. Keep local and production auth configuration pointed at their intended projects; accounts do not transfer between Supabase projects.

To enable Google sign-in for parents and tutors, enable Google under Supabase Auth → Providers and add its Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI in the Google OAuth client. Add `https://idilewa.com/auth-callback.html` to Supabase Auth's allowed redirect URLs. For local development, also allow `http://localhost:3000/auth-callback.html` (Vercel dev) and `http://localhost:5173/auth-callback.html` (Vite dev). The app constructs the callback using the current origin and persists Supabase sessions with PKCE. Parent Google sign-in completes or verifies the parent profile before checkout; a linked, consent-verified learner is still required to book a session. Apply the open educator registration migration above before deploying the tutor signup changes. Tutor sign-up collects the required profile details and safeguarding agreement; invitation codes are not required. Verified Google adults can complete tutor registration on the callback page without re-entering their email or password. Configure the OAuth client ID and secret in Supabase, never in the frontend or Vercel `VITE_` variables.

New child registration stays paused until guardian approval email delivery has a sender on a domain verified in Brevo. Existing child accounts can still sign in; adult and open educator registration remain available. Use a verified domain sender rather than a public mailbox address.

Configure these server-only Vercel variables for welcome emails and guardian approvals:

```dotenv
SUPABASE_SERVICE_ROLE_KEY=your-server-only-service-role-key
GUARDIAN_TOKEN_SECRET=use-a-random-secret-of-at-least-32-characters
APP_BASE_URL=https://your-production-domain.example
IDILEWA_BREVO=your_brevo_api_key_here
EMAIL_TEST_SECRET=use-a-random-secret-of-at-least-32-characters
BREVO_SENDER_EMAIL=no-reply@your-verified-domain.example
BREVO_SENDER_NAME=Idilewa
```

All mail goes to the Brevo REST API (`POST https://api.brevo.com/v3/smtp/email`) with the key in the `api-key` header. `IDILEWA_BREVO` is the only key name; there is no SMTP client. The server loads local environment values with `dotenv` and fails fast if `IDILEWA_BREVO` or a valid `BREVO_SENDER_EMAIL` is missing, and it prints the full Brevo response body when Brevo rejects a message. Keep both server-side; never add a `VITE_` prefix. `BREVO_SENDER_EMAIL` must be a sender verified in Brevo; `BREVO_SENDER_NAME` is optional and defaults to `Idilewa`.

After Supabase creates an account, the app requests a welcome email from `/api/auth/welcome`. The server verifies the new account through Supabase and sends the message through Brevo to the email address on that account; it does not depend on the user remaining signed in. The responsive welcome message introduces Idilewa and four ways to begin: language learning, voice practice, stories and culture, and coding/STEM. Its sign-in link returns the user to the canonical production login page. A failed welcome-email delivery is reported without discarding the newly created account.

When a parent approves a child's one-time sign-up code, the parent also receives the requested Ìdíléwa welcome template with the code to share with their child. The child continues to receive the existing short-lived sign-up-code email.

Account activity emails (sign-up, sign-in, sign-out, password reset) are sent by the Supabase Edge Function `supabase/functions/auth-activity`. The app calls it with the signed-in user's access token; the function checks the user with Supabase and sends the message through Brevo. If the function is not deployed, the app falls back to `/api/auth/welcome?action=activity` on Vercel.

Set these Edge Function secrets in the Supabase dashboard (Edge Functions -> Secrets):

```dotenv
IDILEWA_BREVO=your_brevo_api_key_here
BREVO_SENDER_EMAIL=no-reply@your-verified-domain.example
BREVO_SENDER_NAME=Idilewa
```

Deploy the function with `npx supabase functions deploy auth-activity --project-ref jimiykxrjetomvpeoaeu` after `npx supabase login`. `verify_jwt` is enabled in `supabase/config.toml`.

Supabase Auth's own sign-up confirmation and password-reset messages are managed by Supabase, not the app's Brevo API client. To send those messages through Brevo too, configure a Brevo SMTP credential in Supabase Auth's SMTP settings and keep the existing branded email templates. The REST API key in `IDILEWA_BREVO` is not an SMTP credential.

To prove delivery, sign in and call `POST /api/guardian/email-test` with an empty body, or set `EMAIL_TEST_SECRET` in Vercel and call it with the header `x-email-test-secret` plus a JSON body `{ "to": "you@example.com" }`. A `200` means Brevo accepted the message; a `502` means Brevo refused it and the server log holds the exact response body.

Never expose `SUPABASE_SERVICE_ROLE_KEY`, `GUARDIAN_TOKEN_SECRET` or the Brevo API key in a `VITE_` variable. Verify the sender domain and rate-limit policies before launch. Set `APP_BASE_URL` to the canonical HTTPS site origin. With `GUARDIAN_TOKEN_SECRET` set to the same secret in your shell, run `node scripts/create-educator-invite.mjs`; provide the printed SQL to a trusted Supabase operator, then share the code with the intended educator once. The database consumes it atomically during account creation.

Before serving real users, configure automated database backups/PITR for the selected Supabase plan, document retention and deletion policies, restrict production access, and test restoring a backup into a separate project. Schedule review of database logs, Auth/email delivery, API errors and rate limits. These operational controls are project/provider settings and are not established by the repository alone.

Lesson completion and code attempts use the account-backed Supabase tables when a user is signed in; database failures are shown rather than silently treated as successful saves. The client also exposes remote voice-record methods, but the current voice score is simulated and is not persisted or a verified assessment. Guest records and significant learning UI state remain local, so cross-device continuity for every activity is not yet complete.

### Translation service

The voice studio uses its curated phrasebook for exact English-to-language matches, then calls the server-side Plotweaver translation proxy for supported source/target languages. Configure `PLOTWEAVER_API_KEY` in Vercel's Production and Preview environments (or migrate the existing `Idilewa` variable to that name); never expose it in a `VITE_` variable or browser bundle. Plotweaver's current translation endpoint supports Yorùbá, Hausa, Igbo, Nigerian Pidgin and English; it does not currently provide translation for every language in its speech catalogue. Text-to-speech and voice cloning use the languages enabled for the key. Speech-to-text currently supports Yorùbá, Hausa, Igbo, Nigerian Pidgin and English. The voice page loads the available language lists from Plotweaver instead of claiming unsupported languages work. Machine translation can miss idiom, context and tone marks; fluent-speaker review is recommended for important text.

### AI Conversation and Plotweaver voice services

The `/api/ai/conversation` endpoint calls Gemini and never returns a fabricated response when the provider is unavailable. Configure `GEMINI_API_KEY` (and the Supabase server credentials) in Vercel before enabling production chat. A key that Google rejects produces an explicit `503` naming `GEMINI_API_KEY`, and the UI reports that failure instead of inventing a reply.

The `/api/ai/knowledge` endpoint is restricted to authenticated educators. `POST` submits a note as pending, `GET?status=pending` lists the review queue, and `PATCH` approves or rejects a note. Include the current Supabase access token as a bearer token. Example submission:

```json
{
  "language": "yo",
  "category": "vocabulary",
  "title": "Family greeting",
  "content": "Reviewed explanation of a greeting.",
  "source_name": "A named language reference",
  "source_url": "https://example.org/language-reference"
}
```

Only approved notes for the selected language are included in retrieval. Set `GEMINI_EMBEDDING_MODEL=text-embedding-004` to add semantic embeddings through Gemini (the configured model must return 768 values); otherwise the search uses language-filtered full-text matching. The included JSONL examples are synthetic, marked `review_required`, and are not an evaluated or fine-tuning corpus.

The `/api/plotweaver/*` Vercel function keeps the Plotweaver key server-side and proxies language/voice discovery, speech generation, translation, transcription and voice cloning. The production language-list endpoint currently reports TTS, transcription, and translation for Yorùbá, Igbo, Hausa and Nigerian Pidgin; Swahili is listed for TTS and transcription but not translation. AI Conversation uses this service for voice input and playback where supported, and reply translation is sent to Plotweaver's `/translations` endpoint with the server-side `PLOTWEAVER_API_KEY`. The same service backs `/api/translate`, which lists translation languages on `GET` and translates on `POST`; both calls answer `503` with an explicit message when Plotweaver has not enabled translations for the key's account. For local API testing use `vercel dev`; plain Vite only serves the front end. Generated audio and recordings are not stored by Idilewa; recordings are sent to Plotweaver for the requested transcription or voice-clone operation.

Voice cloning requires an explicit ownership/permission confirmation and a clean 4–8 second clip. The public application limits uploads to 4 MB to fit serverless request-size limits; non-Nigerian voice samples require an exact transcript. Created voice IDs are saved only in the current browser’s local state; the public API does not expose clone enumeration or deletion. Plotweaver usage may incur charges, so configure provider-side usage limits and monitor consumption. The API endpoint is public; CORS only governs browser access and is not authentication. Do not upload a child’s or another person’s voice without their informed permission. Set `IDILEWA_ALLOWED_ORIGINS` to the exact GitHub Pages frontend origin if using a separate static site; keep API and frontend on the same trusted deployment where possible.

The GitHub Pages workflow publishes only the static frontend and cannot host `/api/plotweaver/*`. For the requested “both” deployment, the Vercel project must host the API functions, and its canonical non-www origin (`https://idilewa.com`) should be set as `VITE_PLOTWEAVER_API_BASE_URL` for the Pages build; the Vercel-hosted app uses its same-origin API path. Configure the key separately in Vercel; GitHub Pages must never receive the API key. Confirm the actual Pages origin and Vercel project environment before enabling paid API calls.

### Preview Production Build
```bash
npm run preview
```
Serves the production bundle at `http://localhost:4173`.

Local static previews can run with Vite. To exercise `/api/plotweaver/*`, use `vercel dev` with server-side provider keys configured; never place those keys in `VITE_` variables. Validate changes with `npm test` and `npm run build`.
