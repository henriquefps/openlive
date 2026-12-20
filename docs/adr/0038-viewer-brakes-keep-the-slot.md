# 0038. Viewer brakes: a hidden tab keeps its slot, an idle viewer releases it

- Status: Accepted
- Date: 2026-10-27
- Source: task D1; PLANO.md §15 brakes 5 and 6; refines ADR 0031

## Context

Brake 5 pauses the subscription of a tab that stays in the background for 60 s; brake 6 asks
"Still watching?" after 2 h without interaction. Each could either release the viewer slot or
only stop the media.

## Decision

- **Brake 5 stops the media and keeps the slot.** After 60 s not visible, the player closes its
  pulled tracks (`POST .../unsubscribe`), which ends the egress; the room socket keeps renewing the
  slot lease. When the tab is visible again the stream is pulled again on the SFU session that is
  still connected (one `tracks/new` round trip), so coming back is fast and never meets a full
  stream. Picture in picture (element or document) and a full-screen player count as visible.
- **Brake 6 releases the slot.** Without an answer in 60 s, watching stops through the same path as
  closing the player (`slot.release`), so someone waiting in the queue gets the slot.
- Both are on by default and switch off per instance (`backgroundPause`, `idleCheck` in the admin
  settings; `viewerBrakes` in `/api/me`).

## Consequences

- A hidden tab still holds a slot others may want; brake 6 bounds how long (2 h + 60 s).
- A browser that throttles a hidden tab's timers hard enough to miss lease renewals loses the slot
  as before (ADR 0031); coming back then asks for a slot again.
