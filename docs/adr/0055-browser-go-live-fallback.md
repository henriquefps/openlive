# 0055. Streaming from the browser is a fallback with limited quality; the helper stays recommended

- Status: Accepted
- Date: 2026-11-08
- Source: Henrique's decision of 2026-11-08; amends PLANO.md principle 2 and the "Windows cannot
  stream" consequence of [ADR 0032](0032-windows-helper-backend-last.md); PROTOCOL 1.22

## Context

PLANO.md principle 2 says watching is on the web and streaming is in the native helper: the
helper captures and encodes with the hardware, sends 1440p and 120 fps, captures one app's audio
and keeps the stream alive when the browser tab goes away. ADR 0032 moved the Windows helper to
the end of the plan, so friends on Windows can watch but not stream at all, and nobody can stream
from a computer where they cannot or will not install the helper (a work laptop, a borrowed one).

Desktop browsers can already capture a screen, a window or a tab with
`navigator.mediaDevices.getDisplayMedia` and send it over WebRTC with simulcast. The web app
already publishes cameras that way (protocol 1.12). What the browser cannot do as well:

- Capture and encode are the browser's: often software H.264, more CPU, frame drops under load,
  no control over the encoder's buffer (ADR 0030) or its keyframes beyond the PLIs.
- Audio is what the browser offers: a tab's audio everywhere; the whole system's audio on Windows
  and ChromeOS (Chrome's `systemAudio`); on Linux and macOS often nothing but a tab. No
  per-application capture (ADR 0029), and no voice sink (ADR 0045).
- 120 fps is not offered by any browser's screen capture in a way we can rely on, and an AV1
  second track (ADR 0043) costs too much CPU on a software encoder.
- The stream lives as long as the tab: closing it, reloading it or the computer sleeping ends it.

## Decision

1. **The browser is a fallback.** On a desktop browser with `getDisplayMedia`, the Go live panel
   offers "Stream from the browser". The helper stays the recommended path: when one is online
   the panel is exactly as before, with a discreet link to the browser option; when none is, the
   panel leads with "Install the helper (recommended)" and its benefits (up to 1440p and 120 fps,
   one app's audio, lower CPU), the download for Linux and macOS, and on Windows a note that the
   Windows helper is not available yet. No preference is stored: the choice is made each time.
   Phones (no `getDisplayMedia`) do not see the option.
2. **Same rules, own routes.** The web tab publishes its own SFU session through
   `POST /api/rtc/rooms/:roomId/browser/publish` (session cookie), which runs every check of the
   helper's `publish` (permission, quota brake, preset, bitrate, the room's stream limit with the
   publications not yet announced) plus **one browser stream per user per room**
   (`409 browser_stream_busy`). The stream is announced on the room socket of the same tab
   (`stream.announce` from a web connection whose `hello.tabId` owns the publication), so the
   room's lifecycle, meter, viewer slots, queue, economy mode and thumbnails work unchanged, and
   viewers need no change at all.
3. **Limited quality, enforced by the server.** A browser stream is at most 1080p60: the presets
   `text` (1080p30) and `game` (1080p60) only, one H.264 video track with the helper's three
   simulcast layers `f`/`h`/`q` (same sizes, frame rates and bitrates, from `@openlive/usage`),
   and an optional Opus audio track. No 120 fps preset and no AV1 track.
4. **The tab is the helper.** Where the room sends `stream.stop` to a helper (terminate,
   moderation, quota brake, revoked permission, room closed or capability off), it sends it to
   the publishing tab. When the tab's socket drops, the stream survives the same 15 s grace and a
   reconnect of the same tab keeps it; after that it ends with `helper_disconnected` (no new end
   reason: a helper before 1.22 would reject an unknown enum value in `stream.ended`). `pagehide`
   sends a beacon to `POST .../browser/unpublish`.
5. **Marked as such.** `StreamInfo.origin` says `browser` (absent means the helper, for older
   clients), and stream cards show a small "Browser" badge. After a browser stream ends, the
   panel suggests installing the helper once (not on Windows).

## Consequences

- PLANO.md principle 2 now reads "streaming is in the helper, with a limited fallback in the
  browser"; ADR 0032's "friends on Windows cannot stream" becomes "can stream from the browser,
  at up to 1080p60 and without per-app audio, until the Windows helper ships".
- PROTOCOL 1.22: the three `browser/...` routes (`BrowserPublishRequest` reuses the helper's
  bodies plus `tabId`), `StreamInfo.origin` (`StreamOrigin`), the error code
  `browser_stream_busy`, `stream.announce` / `stream.update` / `stream.end` accepted from the
  owning web tab, `stream.stop` sent to it, and the thumbnail upload accepted from the owner of a
  browser stream.
- Realtime sessions of browser publications are recorded with `kind = 'browser_publish'`
  (migration 0016), so their egress can be told apart when reconciling (ADR 0027).
- A browser stream depends on the streamer's tab: a background tab may be throttled by the
  browser, and the stream ends if the tab closes. The panel says "keep this tab open".
- The browser's own echo cancellation does not protect a shared tab's audio from the voice
  channel: the voice-echo warning of ADR 0045 is shown when the browser captures audio while its
  tab is in voice.
- The browser's encoder is not measured here: quality and CPU per browser and OS are left to real
  use. The server's checks do not depend on it.
