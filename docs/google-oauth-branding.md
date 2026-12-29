# Google Sign-In Branding

The Google account chooser shows the name registered on the **Google Cloud OAuth consent screen**, not the name in Idilewa's HTML. When that field is blank, Google falls back to the OAuth redirect host, which for Supabase is:

```text
jimiykxrjetomvpeoaeu.supabase.co
```

That is why the screen reads “to continue to jimiykxrjetomvpeoaeu.supabase.co” instead of “to continue to Idilewa”.

## Fix in Google Cloud

The OAuth client used by Supabase is `73191114288-nrrs9l5no0rck0idh15mql9smeib73or.apps.googleusercontent.com`. Its project number is `73191114288`.

1. Open <https://console.cloud.google.com/apis/credentials/consent?project=73191114288> with the Google account that owns the OAuth client.
2. Open **OAuth consent screen** → **Branding** → **Edit app**.
3. Set **App name** to `Idilewa`.
4. Set **User support email** and **Developer contact information** to the project owner's address.
5. Under **Authorized domains**, add `idilewa.com`.
6. Upload `public/assets/idilewa-mark.png` as the app logo if the project asks for one.
7. Save.
8. If the publishing status is **Testing**, click **Publish app**. The `email` and `profile` scopes are non-sensitive, so this normally does not need a review.
9. Open the Google sign-in flow in a private window. The line must read “to continue to Idilewa”.

Google can cache the old name for a few minutes. A private window rules out a stale tab.

## Verify from the repository

```bash
npm run check:google-branding
```

The check reads the live Google consent page and prints the current app name. It passes only when the name is `Idilewa`.

It accepts optional overrides when the OAuth client changes:

```bash
GOOGLE_OAUTH_CLIENT_ID=... GOOGLE_OAUTH_REDIRECT_URI=... npm run check:google-branding
```

## Removing the Supabase host from the redirect as well

The app name fix changes the consent title. The redirect still goes through Supabase's callback host. To remove `*.supabase.co` from the flow entirely, configure a Supabase custom domain such as `auth.idilewa.com` and point the app at it:

1. Enable the Supabase custom domain for the project and add its DNS records.
2. Add `https://auth.idilewa.com/auth/v1/callback` to the Google OAuth client's authorized redirect URIs.
3. Set `VITE_SUPABASE_URL=https://auth.idilewa.com` in Vercel and local `.env`.
4. Add `https://idilewa.com/auth-callback.html` to Supabase **Authentication → URL Configuration → Redirect URLs**.
5. Redeploy. `VITE_*` values are build-time, so an existing deployment keeps the old URL.

Until the custom domain is live, the app name is the only user-visible change. Do not change `VITE_SUPABASE_URL` before the domain resolves and serves the Supabase Auth endpoints.
