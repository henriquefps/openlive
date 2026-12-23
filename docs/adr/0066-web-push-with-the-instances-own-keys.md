# 0066. Web Push for the web app, with the instance's own keys

- Status: Proposed
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; extends ADR 0063, amends ADR 0022, builds on ADRs 0044, 0047 and 0058

## Context

There is no iOS app: people on an iPhone use the web app from the Home Screen, and it says nothing
while it is closed. The Android app has push through a Firebase project the admin creates (ADR 0063).

Browsers have a push of their own. The site signs with a key pair it makes itself (VAPID, RFC 8292),
the browser's maker delivers (Google, Mozilla, Apple, Microsoft), and the message is encrypted from the
site to that browser (RFC 8291). No account and no project are involved.

## Decision

- **Nothing to set up.** The instance makes its key pair the first time someone opens the
  notification settings, and keeps it in `platform_settings`, sealed as ADR 0058 seals credentials but
  under `SESSION_SECRET`, which every instance has (`CREDENTIALS_KEY` exists only on Deploy button
  ones). If that secret changes, the instance makes a new pair and forgets the browsers of the old
  one; each registers again when the app is next opened there.
- **The Android app's rules** (`push/notify.ts`): the same two kinds, the same check of the room's
  access when sending, the same 10 minutes for a restarted stream, never your own actions.
- **The words travel in the message.** The push service cannot read them, so the browser does not ask
  the instance for them as the Android app does. The Worker writes them in the language the browser
  last used.
- **Per browser, tied to its session.** One `push_browsers` row per session. Signing out or revoking the
  session ends it, a renewed session takes it along, and a 404 or 410 from the push service deletes it.
- **Not for a room on screen.** Browsers now send `room.viewing` too. The room knows the browser by
  when its session began, which a renewal does not change.
- **Every push shows a notification**, since an iPhone ends the subscription of an app that stays
  silent. So whether to send is decided on the server, never in the service worker.
- **A tap** goes to a tab or installed app that is already open, which moves to the room without a
  reload (its voice goes on), else opens a new one.
- **The icon's number** is the unread mentions. The service worker adds one per mention while the app
  is closed; an open page puts the real number. The server is not asked, which would cost a request to
  every room.
- **WebCrypto only**, no dependency. A test checks the encryption against the standard's own example.
- **Within Workers Free.** Batches of 40 to user hubs, as for phones, one request per browser. An event
  costs up to three more small D1 reads, and nothing is written in Durable Objects.
- **Installing is explained, not pushed.** An iPhone gets a guide (Share, Add to Home Screen) in the
  notification settings and a hint on the spaces page that stays dismissed. Chrome and Edge get a
  button. Settings › Install the web app always has the way.

Rejected: Firebase for the web too, because every admin would need a project; a list of allowed push
services, because browsers change their addresses and a missing one would fail in silence. Any public
https host name is accepted, and all it ever gets is an encrypted message.

## Consequences

- The push service learns which browser an instance notifies, when, the message's size and the
  instance's address (sent as the contact), never what about.
- The words are fixed when sent: a message deleted later stays in a notification already delivered.
- **Someone with the Android app and the web app on one phone gets both**, each with its own switches.
- A session unused for 30 days ends, and its notifications with it.
- An iPhone needs iOS 16.4 or later and the app on the Home Screen. Browser tabs there have no push.
- The number on the icon goes down on this device only when the app is opened here, not when the
  mentions are read on another one. It leaves out rooms someone is a guest in without being in the
  space, whose unread messages the web app does not count anywhere.

## Evidence

- Chrome 159 on Linux, through Google's push service, no Openlive tab open: a mention and a stream
  started by a second account were shown, and a tap opened the room in a new tab and in one already
  open. With the room on screen, nothing came.
- Chrome 134 on an Android 16 emulator, its process killed: the mention was shown.
- `apps/api/test/push.test.ts` (who is told, the encrypted words, the signature, the batches, sessions,
  the keys) and `apps/web/test/push-ui.test.tsx` (each state of the settings, installing).
- Not tested on an iPhone.
