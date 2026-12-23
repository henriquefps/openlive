# 0063. Android push through each instance's own Firebase project

- Status: Proposed
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; amends ADR 0022, builds on ADRs 0044, 0047, 0049 and 0058

## Context

The Android app says nothing while it is closed (ADR 0022). One signed app serves every instance, and
Android delivers messages through Google, whose usual setup builds one Firebase project into the app.
That project would be the maintainer's: every instance would send through it, or through a relay in
front of it, and other people's users would pass through the maintainer's account. That is ruled out.

Firebase's Android SDK takes a project at run time, and several at once. React Native's Firebase
messaging package only uses the one built into the app.

## Decision

- **The project belongs to the instance's admin.** The app ships without one. The instance hands the
  signed-in app the project's public settings (`GET /api/push`), the app registers with that project
  and gives the instance its token. The path is the instance's Worker, Google, the phone. Without a
  project there is no push, and the app says so.
- **A local native module** (`apps/mobile/modules/openlive-push`) holds one Firebase app per project
  and receives the messages, also with the app swiped away and no JavaScript running.
- **Google gets ids only:** the registration, the kind, the space, the room, and the message or
  stream. The phone then asks the instance for the words (`GET /api/push/notice`), with a key of its
  own that opens nothing else, and the instance checks again that the person can enter the room. No
  answer: a general line with the server's name. Nothing left to tell (the stream ended, the message
  was deleted): no notification.
- **What notifies:** a mention of you in a chat, and a stream that starts in a room you can enter.
  Both are on by default, with a switch each and one for the whole server, per phone. A stream that
  the same person restarts in the same room within 10 minutes is not news again.
- **Not for a room on screen on that phone.** The app tells the room (`room.viewing`), which keeps it
  on the socket. A phone that loses its network on leaving cannot say so, so one that has not pinged
  for 45 s no longer counts.
- **Within Workers Free.** The room reads the devices with one D1 query and hands them out in batches
  of 40 to user hubs: each message is one request to Google, and an invocation may make 50. Nothing
  is written in Durable Objects per notification; D1 is written when a phone registers or changes a
  switch, and when Google says a token is dead, which deletes it.
- **The admin's credentials** are a service account key and `google-services.json`, stored as ADR 0058
  stores the others, or as the Worker secrets `FIREBASE_SERVICE_ACCOUNT` and
  `FIREBASE_GOOGLE_SERVICES`, which win. Google has to accept the key before it is stored.

Rejected: a relay run by the maintainer, for the reason above; UnifiedPush, because it needs a second
app on the phone.

## Consequences

- Each admin who wants push creates a Firebase project (free, about ten minutes:
  [push-notifications.md](../push-notifications.md)).
- Google learns which phones an instance notifies and when, never what about.
- The SDK does not tell the app when the token of a project added at run time changes. The app asks
  at every start; until the next start after a change, that phone gets nothing.
- Firebase's messaging library is Apache-2.0, but it brings parts of Google Play services under
  Google's own terms, as the QR scanner's library already did. A phone without Play services has no
  push, and the rest of the app works.
- **iOS will need something central.** Apple ties push to the key of whoever publishes the app, so an
  instance's own project cannot reach it. That is a decision for when there is an iOS app.
- Whether 40 requests per hub call hold on Workers Free was not measured on a deployed instance. If a
  batch fails it is logged, and the others still go.

## Evidence

- Phone (Android 17), release-signed build without `google-services.json`, app swiped away and no
  process running: mentions from two development instances, each with its own Firebase project,
  arrived 0.7 and 0.8 s after they were written, each with its own server's words.
- `apps/api/test/push.test.ts`: who is told, what Google receives, the batches and the dead tokens.
