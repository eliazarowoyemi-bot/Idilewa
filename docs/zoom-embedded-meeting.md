# The Embedded Zoom Lesson Room

The lesson happens inside `idilewa.com`. `/lesson-room?room=<id>` mounts the Zoom Meeting SDK
(Client View) in the page, so nobody is handed to `zoom.us`, `app.zoom.us/wc` or a second window
when a lesson starts.

## The room on screen

The Zoom Client View opens in **speaker view** (`defaultView: 'speaker'`, dark theme), which is the
layout the design asks for: whoever is teaching fills the wide stage in the middle of the room and
the other faces wait in the vertical rail at the top right. The Idilewa mark sits over the top-left
corner with the lesson topic, a "Recording for safeguarding" badge and, for an observer, a
"Monitoring, camera off and muted" badge. Zoom's meeting header is off
(`showMeetingHeader: false`) so the brand bar is the only header.

## Who is in the room

| Role | Signature | Camera | Microphone | Record | Host tools |
| --- | --- | --- | --- | --- | --- |
| Tutor who owns the lesson | `role: 1` | yes | yes | yes | yes |
| Learner / guardian | `role: 0` | yes | yes | no | no |
| Safeguarding observer | `role: 0` | **no** | muted on arrival | no | no |

`GET /api/zoom/session` decides the role on the server and returns one short-lived signature:

- **Host** — the caller's id is the meeting's `educator_id`, or the `educator_id` on a
  `lesson_bookings` row for that meeting.
- **Participant** — the learner the meeting names, the learner's own invited address when the lesson
  was created before their sign-in existed, or the guardian address the invitation was sent to.
  Any other account, including an unrelated tutor, is refused.
- **Observer** — a signed watch link minted on the safeguarding desk at `idilewa.com/safeguarding`
  (see below). No learner profile is needed.

The response carries the SDK key, the signature, the meeting number, the passcode, the display name
and the role. It never carries `start_url`, `join_url`, the tutor id or the SDK secret.

## Safeguarding: the observer link and the recording

- The tutor creates a lesson (`POST /api/dashboard/educator`, action `create-zoom-meeting`). The
  family gets the room link, and **safeguarding gets a copy** addressed to `ADMIN_ALERT_EMAIL`
  (falling back to `SUPPORT_EMAIL`). That copy carries the same room link with `&watch=<token>`.
- The token is an HMAC over the room and a label, signed with `ZOOM_OBSERVER_SECRET`, minted by
  `src/server/zoomObserver.js`. It lasts six hours and opens one room. A stolen link cannot reach
  any other lesson, and the signing secret never leaves the server.
- The observer lands straight in the meeting (no prejoin card), arrives muted, and the room hides
  Zoom's video control for them. The server still owns the real gate: their signature is
  participant-only, so nothing they do in the browser can make them host.
- Meetings are created with `auto_recording: 'cloud'`, so Zoom records the lesson from the moment it
  starts and shows its own recording notice. `ZOOM_AUTO_RECORDING=none` turns that off for an
  account without cloud recording capacity.
- Zoom's recording webhooks (`recording.started`, `recording.completed`,
  `recording.transcript_completed`, `recording.paused`, `recording.resumed`, `recording.deleted`)
  write a row to `lesson_recording_notices`, record `tutoring.recording_started` /
  `tutoring.recording_completed` in `activity_events`, and email safeguarding. The desk shows them
  under **Recording notices** with a link to the cloud recording.
- The same desk copies the family's own room link, so support can resend it to a guardian who lost
  the email. That link is the plain `/lesson-room?room=<id>`; only a signed-in member of that
  lesson can open it.

## The safeguarding desk lives on idilewa.com

`idilewa.com/safeguarding` is the team's surface. It is an ordinary page of the site, not a screen
of the separate admin console, because the meeting, the room and the recordings are all on
idilewa.com.

- `GET /api/monitor?days=1|7|30|90` returns lessons running now or soon, the two links, and the
  recording notices. `POST /api/monitor` with `{ meetingId }` mints one fresh watch link.
- Both routes are rewrites onto `api/dashboard/[...path].js`, so no new serverless function is
  needed. `api/dashboard/[...path].js` dispatches `monitor`.
- The gate is `src/server/safeguardingAccess.js`: a valid bearer token **and** an `active` row in
  `admin_users` whose role is `super_admin`, `operations`, `safeguarding` or `auditor`. A signed-in
  learner, parent or tutor gets 403, and the page says so.
- Every visit writes `safeguarding.overview_viewed` and every watch writes
  `safeguarding.lesson_watched` to `admin_audit_log`, with the hashed address and the user agent.
  A failed audit write is logged and swallowed so it can never block a watch.
- The desk is not linked from public navigation. Share the URL with the team; the page hides
  itself from search engines with `noindex`.

## Environment

Only idilewa.com needs these now; the safeguarding desk is a page of the same site.

| Variable | Where | Purpose |
| --- | --- | --- |
| `ZOOM_MEETING_SDK_KEY` / `ZOOM_MEETING_SDK_SECRET` | idilewa.com | Meeting SDK app credentials used to sign a join. Falls back to `ZOOM_SDK_KEY` / `ZOOM_SDK_SECRET`. |
| `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` | idilewa.com | Server-to-Server OAuth that creates and updates the meetings. |
| `ZOOM_WEBHOOK_SECRET_KEY` | idilewa.com | Verifies `POST /api/zoom/webhook`. Also accepts `ZOOM_WEBHOOK_SECRET_TOKEN`. |
| `ZOOM_OBSERVER_SECRET` | idilewa.com | Signs the watch links. At least 32 characters. |
| `ADMIN_ALERT_EMAIL` | idilewa.com | Safeguarding inbox for the observer link and the recording notices. Falls back to `SUPPORT_EMAIL`. |
| `ADMIN_CONSOLE_URL` | idilewa.com | Console link printed in those emails. Defaults to `https://admin.idilewa.com`. |
| `ZOOM_AUTO_RECORDING` | idilewa.com | `cloud` (default) or `none`. |
| `ZOOM_MEETING_SDK_VERSION` | idilewa.com | Pins the SDK build. Defaults to `6.10.5`. |

Adding or changing any of them needs a new deployment: Vercel injects variables at build time.

## Zoom Marketplace

1. **Meeting SDK app** — add a Meeting SDK app to the same account. Copy its Client ID and Client
   Secret into `ZOOM_MEETING_SDK_KEY` / `ZOOM_MEETING_SDK_SECRET`. The SDK is only usable by users
   outside your account once the app is published; publish it before a family outside the account
   joins.
2. **Server-to-Server OAuth app** — already used for meeting creation (`ZOOM_*` above). It needs the
   meeting scopes it already has.
3. **Feature → Cloud Recording** must be on for the account, and the account needs cloud recording
   storage. Recording disclaimers are on by default and are what the child sees in the room.
4. **Event subscriptions** — point the webhook at `https://idilewa.com/api/zoom/webhook`, subscribe
   to `meeting.started`, `meeting.ended` and the `recording.*` events, and put the signing secret in
   `ZOOM_WEBHOOK_SECRET_KEY`. The endpoint answers Zoom's `endpoint.url_validation` handshake.
5. **Participant video off for observers** is a UI guarantee in this repo. If the account wants it
   enforced at Zoom level too, the host can switch off "Start video" under Host tools → Participant
   permissions during a lesson.

### Where each value comes from

| Value | Where it comes from |
| --- | --- |
| `ZOOM_MEETING_SDK_KEY` / `ZOOM_MEETING_SDK_SECRET` | Zoom Marketplace → **Develop → Build App → Meeting SDK** → *Basic Information* → **Client ID** and **Client Secret**. In the app's *Embed* tab, allow the domain `https://idilewa.com`. The app must sit in the same Zoom account that owns the lessons, or the room will refuse to join them. |
| `ZOOM_OBSERVER_SECRET` | Not from Zoom. Any random string of 32+ characters, for example `openssl rand -hex 32`. It signs the watch links, so changing it invalidates every link already emailed. |
| `ZOOM_ACCOUNT_ID` / `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET` | A separate **Server-to-Server OAuth** app on the same account. This one creates the meetings; the Meeting SDK app joins them. |
| `ZOOM_WEBHOOK_SECRET_KEY` | The **Secret Token** shown on the app's *Feature → Event Subscriptions* page, after you point the subscription at `https://idilewa.com/api/zoom/webhook` and tick the `recording.*` events. |

Add all of them in Vercel → the `idilewa` project → *Settings → Environment Variables* → **Production**, then redeploy. Vercel freezes environment variables into a build, so an existing deployment keeps the old (or missing) value until a new one is made. The safeguarding desk says which of the three is missing, so open `/safeguarding` to confirm.

## Verification

The deployment says what it can do, in booleans, without signing in:

```bash
curl -s https://idilewa.com/api/zoom/ready
# {"meetingApi":true,"meetingRoom":true,"watchLinks":true,"sdkKeyIsOAuthClientId":false,
#  "cloudRecording":true,"webhookSigning":true,"sdkVersion":"6.10.5"}
```

`meetingRoom: false` means the embedded meeting has no credentials. `sdkKeyIsOAuthClientId: true`
means `ZOOM_MEETING_SDK_KEY` holds the OAuth client id, which Zoom will refuse with
"Signature is invalid". Neither value is a secret; no key, room or email appears in the answer.

```bash
# The signature endpoint refuses an anonymous caller.
curl -s -o /dev/null -w '%{http_code}\n' "https://idilewa.com/api/zoom/session?room=<uuid>"   # 401

# An observer link opens the room, not a Zoom page.
curl -s -I "https://idilewa.com/lesson-room?room=<uuid>&watch=<token>" | head -1                 # 200

# The desk mints the same link for a signed-in safeguarding admin.
curl -s -X POST https://idilewa.com/api/monitor -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' -d '{"meetingId":"<uuid>"}'
```

`tests/safeguardingConsole.test.js`, `tests/zoomSdk.test.js`, `tests/zoomSession.test.js`,
`tests/zoomObserverToken.test.js`,
`tests/zoomRecordingNotices.test.js`, `tests/zoomAdminNotices.test.js`,
`tests/zoomMeetingRoom.test.js` and `tests/zoomEmbeddedWiring.test.js` cover the signature, the role
matrix, the observer token, the recording trail, the room's rules and the deployment wiring.

## Known constraints

- No `Cross-Origin-Embedder-Policy` is set, so the SDK runs without `SharedArrayBuffer`. Video and
  audio work; some optional features (certain virtual backgrounds) do not.
- The SDK bundle, stylesheet and codec payload load from `https://source.zoom.us/<version>`; the
  version is pinned and listed in the Content Security Policy in `vercel.json`. A new Zoom origin
  must be added there.
- The old in-browser room in `src/lessonRoom.js` remains as the fallback for a deployment without
  Meeting SDK credentials; it is not used when the credentials are present.
