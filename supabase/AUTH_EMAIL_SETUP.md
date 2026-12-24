# Branded authentication email setup

Supabase Auth creates accounts and sends email-confirmation links to the callback page.

Password recovery does not depend on Supabase SMTP. The Vercel `/api/auth/welcome?action=email-code` endpoint mints a recovery token with `admin.auth.admin.generateLink({ type: 'recovery' })` and sends the branded email through Brevo, so the message arrives even when the project's Auth SMTP is unconfigured or failing. The email carries both the six-digit code and a `token_hash` link back to `/auth-callback.html?type=recovery`, which verifies on any device. If link generation is unavailable, the endpoint falls back to Supabase's own `/auth/v1/recover` with `redirect_to` pointing at the same callback page. Confirmation and other Auth emails still use Supabase SMTP and the branded templates declared in `supabase/config.toml`.

If recovery requests answer 502 in the logs, Brevo rejected the send (`IDILEWA_BREVO`, `BREVO_SENDER_EMAIL`). If they answer 503, the project is missing the rate-limit function or server credentials: run `supabase/manual/password_recovery_repair.sql`, which also backfills profile rows so a recovered account can finish signing in.

## Database deployment order

Apply the repository's pending Supabase migrations before deploying the application. In particular, child sign-in checks `child_guardian_is_approved()`, and parent/educator dashboards require the educator-consent tables and RPCs. Deploying the application before those migrations are applied can prevent child sign-in and make the dashboards unavailable.

Link the Supabase CLI to the Idilewa project, inspect the pending migrations, then apply them with `supabase db push`. Do not link or push against a different project.

To have authentication messages arrive from Idilewa rather than the default Supabase sender:

1. Verify the Idilewa sending domain in Resend and ensure the configured `RESEND_FROM_EMAIL` address is authorized.
2. In the Supabase project, open **Authentication → SMTP Settings**, enable custom SMTP, and configure Resend:
   - Host: `smtp.resend.com`
   - Port: `465` (or the port recommended by Resend)
   - Username: `resend`
   - Password: the Resend API key, entered directly in Supabase and never committed to this repository
   - Sender name: `Idilewa`
   - Sender email: the verified Idilewa address used by `RESEND_FROM_EMAIL`
3. Deploy `public/assets/idilewa-mark.png` to `https://idilewa.com/assets/idilewa-mark.png` before enabling the confirmation template. Preview the auth-template changes with `supabase config diff --project-ref <project-ref>`. The confirmation email uses Supabase's `{{ .ConfirmationURL }}` link, which returns through `/auth-callback.html` and establishes the PKCE session.
4. Apply the reviewed template settings with `supabase config push --project-ref <project-ref>`. This project config declares only the four email templates; it does not configure or replace SMTP credentials.
5. Keep email confirmation enabled. The sign-up screen handles both confirmation-required accounts and projects configured to return an immediate session; production should require email confirmation.
6. Send a test sign-up, email-code sign-in, and password-reset message to confirm sender authentication, branding, and delivery.

The SMTP and template settings live in the Supabase Auth project configuration; Vercel environment variables alone do not change them. Ordinary password sign-in does not send an email notification. Password-recovery codes use the Supabase SMTP sender configured above and are subject to Supabase Auth code expiration and the `auth_email_code` rate limits. Email/password sign-up confirmation is delivered by Supabase SMTP and can be resent from the sign-in page.
