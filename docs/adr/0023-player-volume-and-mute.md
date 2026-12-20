# 0023. Player volume and mute, remembered per streamer; one audible stream in multi-view

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 23; §10 "Áudio no player"

## Context

App audio is optional (ADR 0008), and every game and source sounds different. Multi-view shows
several streams at once.

## Decision

- Every player has **volume and mute**, with keyboard shortcuts (`M` to mute, arrows for volume
  when the player has focus).
- Volume is **remembered per streamer** (in `localStorage` and, when logged in, in the profile).
- **Multi-view plays one stream's sound at a time**: the highlighted one; clicking another stream's
  sound icon moves the sound to it.
- A "no audio" indicator shows when the streamer has not turned app audio on.
- On mobile, "tap to unmute" is still needed (autoplay policy).

## Consequences

- See ADR 0026 for the proposed lip-sync change in the viewer, which affects the player.
