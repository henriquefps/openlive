# Changelog

All notable changes to Openlive. The server (Worker and web app) and the helper share one version.
The wire protocol has its own version, in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Unreleased

**Added**

- The web app has the instance's name and icon, when the admin set them, in the browser's tab, the top
  bar, the installed app and its notifications. An instance without them looks as before. **If your
  icon is from 0.2.1 or earlier, choose the image once more** under Platform settings › Name and icon:
  the browser then also makes the shapes that phones want. An iPhone that already has the web app
  keeps the old name and icon until it is removed and added again
  ([ADR 0069](docs/adr/0069-the-web-app-has-the-instances-name-and-icon.md)).

## 0.2.1 (2026-12-23)

No helper release: the helper has nothing new and stays at 0.2.0.

**Added**

- Notifications in the web app, with nothing for the admin to set up: someone mentions you in a chat,
  or a stream starts in a room you can enter. Each person turns them on per browser, with a switch for
  each kind, under Settings › Notifications. The instance signs with keys of its own and the browser's
  push service cannot read the message. On an iPhone they need iOS 16.4 and the web app on the Home
  Screen (protocol 1.27, [ADR 0066](docs/adr/0066-web-push-with-the-instances-own-keys.md)).
- How to install the web app, under Settings › Install the web app: a guide on an iPhone, a button
  where the browser has one. The installed app's icon shows how many mentions are unread.
- A mini player on the web. Leaving a room, by the arrow, a link, the sidebar or the browser's back,
  keeps the stream and your slot: a row at the bottom on a phone and with the sidebar folded, a card
  in the open sidebar. A tap goes back to the room; only X stops it. "Still watching?", your place in
  line and a slot offered to you are answered there.

- Anyone who may enter a room can be mentioned in its chat, connected or not, even if they never
  opened it. The list shows who is in the room first, then the others marked "Away"; two people with
  the same name show their role and when they joined. A message without a mention reads nothing
  more from the database (protocol 1.28,
  [ADR 0068](docs/adr/0068-mention-anyone-who-may-enter-the-room.md)).

**Changed**

- With the sidebar folded, the top bar has the voice controls: the room, "You're on camera", mute,
  deafen, the camera, the devices and disconnect.
- The Spaces page lists the rooms you are a guest in, so the arrow of a single room no longer ends
  on an empty list.
- The sign-in page shows the instance's name and icon, when it has them, with its address.

**Fixed**

- On the desktop the player's control bar covered part of "Watch now" when a slot was offered, so a
  click there did nothing.
- On a phone turned sideways, watching a stream in one room while in voice in another hid the voice
  controls.
- With a larger browser font, a window between the phone and the desktop widths had neither the
  sidebar nor the voice controls.

**Android app (beta)**

- A tap on a notification opens its room. When Android had ended the app, it opened the server list.
- With the app away, the cameras of your voice room are no longer received, only the voices; they
  come back about 3 seconds after you return.
- The mention list offers everyone who may enter the room, with the people who are away marked.
- "Not now" to the microphone question joins the room to listen, and Android's own question no
  longer follows it.
- Turning the camera on for the first time takes one tap; the permission question cancelled it.
- At the largest text size, names in the room are no longer cut short or over the faces, and in a
  full room nobody stays hidden under the person who is speaking.
- The microphone questions, the room's features, who sees a room and the QR scanner have the new
  look. There is no gap above the mini player.

## 0.2.0 (2026-12-23)

**Added**

- A **Deploy to Cloudflare** button in the README: it copies the repository to your GitHub account
  and creates the Worker, the database and the bucket on your Cloudflare account. On the first
  visit the install code creates the admin, and one pasted Cloudflare API token creates what the
  instance needs of Realtime, TURN and Turnstile. Those credentials are stored encrypted in D1; a
  Worker secret with the same name always wins. A workflow in the copy keeps it up to date with
  this repository. One instance per Cloudflare account (protocol 1.25,
  [docs/self-host.md](docs/self-host.md)).
- Push notifications in the Android app, through a Firebase project that belongs to the instance's
  admin: someone mentions you in a chat, or a stream starts in a room you can enter. Google
  receives ids only, never a message or a name. The platform admin sets it up under Platform
  settings › Android notifications and can send a test to their own phone (protocol 1.26,
  [docs/push-notifications.md](docs/push-notifications.md)).
- An instance has a name and an icon of its own, set under Platform settings › Name and icon and
  announced in `/.well-known/openlive.json`. Without them it goes by its address and the Openlive
  logo.
- Cloudflare Turnstile on the e-mail login. The setup creates the widget when it may; without its
  two keys the login has no challenge.

**Changed**

- On a phone the web room is one column, the same in every state: the stage, the people, the chat,
  the voice. The app bar is hidden inside a room. A stream being watched is edge to edge with the
  chat under it, controls are icons that fit 360 px, and sheets hold the quality, the people, the
  voice options, the room menu and the other live streams. With the keyboard open the video
  shrinks; sideways the chat opens beside the video. X stops watching and stays in the room; the
  arrow leaves the room, which stops the stream; both ask first when the stream is full or has a
  queue.
- On the desktop the live streams take the stage with the people in a row under them, and the
  devices and "You're on camera" are in the Voice connected panel.

**Fixed**

- Leaving a stream asks the SFU to stop sending once more when the first request is lost, so it
  does not keep sending to nobody.

**Android app (beta)**

- A new look on every screen, with the same olive identity as the web app: servers, spaces, rooms,
  members, invites and settings are grouped lists.
- The room is one screen: the video on top, then the people, the chat and the voice controls. The
  player's controls are icons, with a sheet for quality and one to switch between live streams.
  Sideways, the video fills the screen and the chat opens beside it.
- Going back keeps the stream playing in a mini player at the bottom of every screen; only its X
  stops it. Voice in another room has a row of its own.
- Picture-in-picture on Android 12 or later: leaving the app while a stream plays keeps it in
  Android's window, with buttons for sound and your microphone. There is a switch for it in the
  settings.
- With the app away and no window, the video stops after 10 seconds and the viewer slot is
  returned after a minute. These rules did not run before.
- The video no longer stays black after the connection comes back.
- Push notifications for mentions and stream starts, with a switch for each and one per server,
  on servers whose admin has set them up.
- Servers show the name and icon their admin chose, with the address next to it, and the app reads
  them again whenever it opens. "Sign out of this server" and "Remove this server" are at the end
  of the settings.

## 0.1.9 (2026-12-06)

**Added**

- An optional cap on how many streams are live at once across the instance (protocol 1.23). Off
  by default. When the platform admin sets it and
  that many streams are live, a new go-live is refused with "This server already has its maximum
  of N live streams at once"; streams already live are never ended by it. The admin overview API
  reports the live streams against the cap. The platform admin sets it under Platform settings ›
  Streams and quality ("Maximum live streams across the instance"); the platform page shows it as
  its own cost protection row, with how many are live against the cap.

**Changed**

- Web settings are a short list of rows in groups (Account, Preferences, Voice and sounds, Devices
  and apps, Help, then Log out), each opening its own screen with its own address
  (`/settings/profile`, `/settings/voice`, `/settings/devices` and so on). On phones each screen is
  a page with a back arrow; from 1024 px the list and the open screen sit side by side. Every
  screen and every control says what it changes. Old links into the one-page settings (such as
  `/settings#devices`) open the screen that holds the section now.
- The platform page (`/admin`) and the platform settings (`/admin/settings`) are lists of screens
  in the same pattern, each screen with its own address (`/admin/limits-brake`,
  `/admin/settings/budget` and so on). A Cost protection group lists every layer with its state
  now (viewers per stream, live streams, viewer brakes, the monthly limit, the circuit breaker, the
  limits brake, the Workers plan, Cloudflare's spending limits), and a new "How cost protection
  works" screen explains them in the order they act. The circuit breaker has a screen of its own.
  The settings still save together from each screen's footer, and leaving with unsaved changes
  asks first. Old links (such as `/admin#brake` or `/admin/settings#settings-budget`) open the
  screen that holds the section now.
- On Workers Paid the limits brake follows the account's real billing cycle, read from the
  Workers Paid subscription (with Billing Read on the token; else the reset day in the platform
  settings, else the calendar month). It also counts the Worker's CPU time, prices Workers Logs by
  volume (GB), and has an optional cap on the overage per billing cycle in US$, next to the per-day
  one, under Limits brake. Releasing the brake by hand now holds back only the trigger that engaged
  it until 00:00 UTC: anything else still pauses it. When the monitor reads no figures for 30
  minutes, the platform admins get one e-mail a day, and the brake's No data badge explains it.
  The Billing cycle screen shows the cycle in use and where it came from, and says when the reset
  day is used. The Limits brake and Monthly limit screens each say what they cover: Workers and
  Durable Objects (what Cloudflare's spend caps cover) against Realtime bandwidth (billed per GB,
  no spend cap).
- After the limits brake or Cloudflare's Durable Object quota closes a connection (close 1013, or
  503 `do_quota_exceeded`), the helper waits 15 minutes plus up to 20 % of jitter before it
  reconnects, honours a `Retry-After` header, adds jitter to its normal reconnect backoff and
  pauses thumbnail uploads during the wait. Spaces and user hubs now check the limits brake at
  every message, as rooms do.
- The limits brake's alert e-mails link to the brake's own screen (`/admin/limits-brake`).
- The settings list and screen columns show a thin scrollbar only while you scroll, hover them or
  move the keyboard focus inside them.

**Android app (beta)**

- Nothing changes on screen in the app in this release. It follows the server's protocol 1.23
  (the instance-wide cap on live streams, which only refuses go-lives from the helper and the
  browser).

## 0.1.8 (2026-11-10)

**Changed**

- New app icon: an olive square with a one-colour glyph, a monitor and its stand with a solid
  "live" circle in front. The web app (favicon, PWA icons, header mark), the mobile app, the helper
  (tray, Linux and macOS icons), the README header and the social preview use it.

**Added**

- Stream from the browser, without the helper (protocol 1.22). On a desktop browser the Go live
  panel offers "Stream from the browser": the browser asks what to share (a screen, a window or
  a tab, with its sound where the browser allows it) and the tab streams at up to 1080p60, with
  the helper's three quality layers. It is a fallback with limited quality: the helper stays the
  recommended way (up to 1440p and 120 fps, one app's sound, lower CPU). With a helper online the
  panel is as before, with a link to the browser option; without one, it leads with installing
  the helper and offers the browser second (on Windows, where there is no helper yet, it says so).
  While live: resolution, frame rate and bitrate, pause, 1080p30 or 1080p60, stop; the stream
  ends 15 s after the tab closes. Viewers need nothing new; cards show a small "Browser" badge.
- Limits monitor and brake. Every 5 minutes the server reads today's Cloudflare figures for each
  Workers, Durable Objects and D1 limit (and on Workers Paid the month's), stores them for the
  admin panel, and e-mails the platform admins at 50 %, 70 % and the brake's share, once a day
  each. At the brake's share (80 % by default, 50 to 95 %, or off) the instance pauses itself
  before Cloudflare's limit: room, space and hub connections and the API calls that reach them
  are refused with "Paused by this instance's limits brake" (503 / close 1013, reason
  `limits_brake`), and the rooms that were awake close their sockets and stop their alarms. Login
  and the admin panel keep working. It releases at 00:00 UTC (on a Paid monthly budget, when the
  month turns over), or by hand from the admin panel's new Limits brake card, which also engages
  it by hand. On Workers Paid the budget is a share of the month's included amounts and/or a
  maximum overage in USD a day. The figures are account-wide, which is why it stops below 100 %.
  The cron now runs every 5 minutes; the usage copy and the sweeps keep their 15.

**Self-host and costs**

- A circuit breaker inside every room, space and user hub object stops one that goes wild before
  it can use up the Cloudflare Durable Objects daily limits. Each object counts its alarms,
  requests and WebSocket messages in memory; far above any real use (for example, more than 120
  alarms in a minute) it stops for 10 minutes: its alarm is deleted, it refuses everything, and
  the trip is logged once and shown on the admin and space status pages. A single socket that
  floods the server with messages is closed on its own. A busy room never comes near the limits.

**Fixed**

- An expired quick room no longer runs its alarm in a loop. After closing the room at its expiry,
  the room kept the past expiry as a deadline and re-armed an alarm that fired at once, forever,
  until Cloudflare refused requests for exceeding the Durable Objects free tier. The room now
  closes once for its expiry and never schedules it again, and a deadline still due after the
  alarm ran is retried a minute later instead of at once. A chat message exactly at its retention
  deadline is deleted by that sweep instead of left due.

**Android app (beta)**

- New app icon: the olive square with the monitor, its stand and the "live" circle.
- Streams sent from a browser tab show a small "Browser" badge on their cards.
- When the instance's limits brake pauses it, the room's banner says so instead of a plain
  "reconnecting".

## 0.1.7 (2026-11-06)

**Android app (beta)**

- Switches (for example "Sons de aviso", the notification sounds) are drawn in the theme colors
  instead of the system's teal thumb.
- The update banner shows the download size in the same decimal MB as GitHub (73.2 MB).

## 0.1.6 (2026-11-06)

- Web: on phones the space page's sections (rooms, members, invites, requests, status, settings)
  are a dropdown instead of a scrolling tab strip that hid the last ones; it shows the pending
  requests count, with a dot when requests has items and another section is open.
- Web: color palettes. Next to Light, Dark and System you can pick Olive (default), Blue, Violet,
  Rose or Graphite, from the theme menu or Settings; the choice is saved in the browser. Live,
  error and warning colors stay the same in every palette.
- The Download page links straight to the helper files in the public GitHub release, with their
  SHA-256, instead of serving them from the server's own storage: the server still offers exactly
  the version its admin pinned, but no download goes through the Worker and no copy sits in R2.
  `pnpm run helper:publish -- --from-release X.Y.Z` now writes only the manifest (check the
  assets exist and are in `SHA256SUMS`); builds you upload yourself (`--version`, `--mac-dmg`) are
  served from the server as before. A fork with its own releases sets `HELPER_RELEASE_REPO`.
- The Android card has a direct "Download APK (X.Y.Z)" button with the SHA-256, set with
  `pnpm run helper:publish -- --android-from-release X.Y.Z`; without it the card links to the
  Android releases as before.

**Android app (beta)**

- Theme: light, dark or system, with the same five color palettes as the web (Olive, Blue, Violet,
  Rose, Graphite); the interface is restyled like the web.
- Space management: rooms, members, invites, join requests, status and settings, and creating
  fixed and quick rooms. You can also create a space.
- Join a room by code, room link or invite. The room menu shares the code and link and manages
  features, access, archive or end.
- Settings has sessions, devices and notification toggles.
- The servers screen shows a banner when a newer Android version is published on the server you
  use; it opens the APK of the official release.

## 0.1.5 (2026-11-03)

**Android app (beta)**

- The microphone works again: the 0.1.4 APK did not declare the microphone permission (a photo
  picker setting removed it), so voice said it had no access without ever asking. The release
  build now refuses an APK that lacks the permissions the app needs.

## 0.1.4 (2026-11-02)

- Global voice shortcuts through the helper: push-to-talk, mute and deafen work while a game has
  the focus (protocol 1.21, `helper.voiceShortcut`). Settings > Voice and the voice bar say when a
  helper provides them; the keys are in the helper's config file (`talk`, `mute`, `deafen`).
- The web calls an instance a "server" in what people read, and hides its address when the address
  is already its name.
- App sign-in carries an invite, so new people can sign up from the app on invite-only servers
  (protocol 11.6).
- The web and the upcoming Android app share one client library (`packages/client`) for the API,
  sockets, chat, watching and voice.

**Android app (beta)**

- The Android app is out as a beta, installed by sideloading the APK from the GitHub Releases
  (`android-v0.1.4`); it is not on the Play Store. Android 7 or later, arm64 and armv7.
- Add servers by address, QR code or invite link, and keep several; sign in through the system
  browser.
- Spaces, rooms and text chat with mentions, edit and delete; the live streams of a room with
  quality, queue and landscape full screen.
- Voice with photos and cameras, push-to-talk, per-person volume and moderation; voice keeps
  running in the background with the screen locked, from a notification with Mute and Leave.
- Sound cues, toasts and a summary of what happened while you were away.
- Profile (name, photo) and personal settings.

## 0.1.3 (2026-11-02)

Helper fixes.

- Video no longer drifts seconds behind the audio. The helper stamped every video frame with
  the nominal frame time, so a still screen, a Wayland capture that only sends changed frames or
  a capture restart (resizing the shared window) slowed the video clock down; viewers' jitter
  buffers grew up to about 10 s while the audio stayed on time. Video timestamps now follow real
  time on Linux and macOS.
- The helper announces the protocol it really speaks (1.20; it said 1.12). The web no longer
  calls it outdated, and the voice sink and the "Allow visual clicks" switch in Go live show up.

## 0.1.2 (2026-11-02)

The first public release.

**Watch**

- Streams in any recent browser, on desktop or phone, with automatic quality and a manual
  override, theater mode, picture in picture, full screen and stats for nerds.
- First frame in about 0.4 s; a queue when a stream is full; background tabs and idle viewers
  stop receiving video but keep their seat.

**Stream**

- A native helper for Linux (Wayland, through the portal and PipeWire; NVENC, VA-API or x264)
  and macOS 13 or later (ScreenCaptureKit and VideoToolbox, signed and notarized).
- Screen or single window with that app's sound; start, pause (privacy curtain), change quality
  and stop from the web. Presets up to 4K60 (native resolution), and 1080p120 and 1440p120 when the admin allows
  120 fps, sent as simulcast layers.
- Visual clicks, if the streamer allows them: a viewer clicks the video and a pulsing marker with
  their name and their chosen color and shape shows on the streamer's screen. KDE Plasma for now.

**Talk**

- Voice per room: mute, deafen, push-to-talk, devices, volume per person, server mute.
- Cameras in voice with a call layout that fills the screen: side by side, a grid, you in a
  corner in a call of two, a click to pin someone, voice-only people in a compact strip.
- Text chat per room with mentions, edit and delete, unread badges and the retention the room
  chooses (none, 7, 30 or 90 days).

**Rooms and access**

- Spaces, fixed rooms and quick rooms with a join code; invite links with roles, approval and
  expiry; restricted rooms, bans and an audit log.
- Sign in with Discord or a magic link by e-mail. English and Brazilian Portuguese.
- On phones, forms open as bottom sheets, tables become card lists and detail panels take the
  full screen.

**Self-host and costs**

- One command sets up an instance on your own Cloudflare account and deploys it
  ([docs/self-host.md](docs/self-host.md)).
- A monthly bandwidth limit with brakes, an economy mode near it, ceilings per platform, space
  and room, and a platform overview with usage, cost and playback health.
