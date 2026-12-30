# Firebase phone alerts

Idilewa uses Firebase Cloud Messaging (FCM) for free web push notifications.
The existing VAPID web-push path remains as a fallback, so a missing Firebase
setting never disables alerts for devices that are already subscribed.

## Create the Firebase project

1. Open [Firebase Console](https://console.firebase.google.com/) and create a
   project. The free Spark plan supports FCM; no billing account is required.
2. Add a **Web app** to the project.
3. Open **Project settings → General → Your apps** and copy the web config.
4. Open **Cloud Messaging → Web Push certificates** and create a key pair.
   Copy the public key.
5. Open **Project settings → Service accounts → Generate new private key**.
   Keep the downloaded JSON private.

## Vercel variables

Add these to the **production** environment of the public project
(`idilewa`), then redeploy. The admin project only needs its existing
`BROADCAST_DISPATCH_SECRET`; it calls the public dispatch endpoint. Vercel injects variables at build time, so an
existing deployment will not see a new value until it is redeployed.

Public Firebase config:

```
FIREBASE_API_KEY=...
FIREBASE_AUTH_DOMAIN=...
FIREBASE_PROJECT_ID=...
FIREBASE_STORAGE_BUCKET=...
FIREBASE_MESSAGING_SENDER_ID=...
FIREBASE_APP_ID=...
FIREBASE_VAPID_KEY=...
```

Server-only service account. Paste the JSON as one value:

```
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...","private_key":"...","client_email":"..."}
```

If pasting the whole JSON on a phone is awkward, set these two server values
instead. Keep the `\n` sequences inside the private key:

```
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-...@....iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n
```

`FIREBASE_SERVICE_ACCOUNT_JSON` is a server secret. It is never sent to the
browser. The public values are safe to expose and are returned by
`GET /api/guardian/broadcast?action=config`.

## Check it

```bash
curl -sS 'https://idilewa.com/api/guardian/broadcast?action=config&probe=1'
```

The response should contain a `firebase` object with `apiKey`, `projectId`,
`messagingSenderId` and `vapidKey`. The `diagnostics` block lists every missing
public value, and `oauth: "ok"` proves the service account can mint an FCM
token.

Then, on a signed-in device:

1. Open the account menu.
2. Tap **Phone alerts**.
3. Allow notifications.
4. On iPhone, add `idilewa.com` to the Home Screen first and open it from that
   icon; iOS only supports web push for installed web apps.

## What Firebase does and does not do

Firebase Cloud Messaging is free web push. It displays in the phone’s
notification centre. It does not send an SMS to the Messages app. SMS needs a
paid gateway such as Twilio.

The device token is stored in `family_task_push_subscriptions` as
`{"provider":"fcm","token":"..."}` with an endpoint of `fcm:<token>`. Invalid
tokens are removed when FCM reports them as unregistered.
