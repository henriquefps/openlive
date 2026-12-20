# 0046. AV1 modes per preset: save data or quality

- Status: Accepted
- Date: 2026-10-28
- Source: Task A4; refines ADR 0043 (AV1 as a second track); PLANO.md §8.3

## Context

ADR 0043 sends a stream's top layer in AV1 at a fixed 65 % of the H.264 top layer's bitrate: AV1
needs about a third less bitrate for a similar picture, so an AV1 viewer costs ~35 % less egress.
That is one way to spend AV1's efficiency. The other is to keep the bitrate and take the better
picture, which matters most for high-motion content (games), where H.264 at the preset's bitrate
already shows blocking. Which is right depends on the instance's budget and on the preset: a host
on the free tier wants every byte saved on Text and code, but may prefer quality on Game.

## Decision

- **Three choices per preset**, set by the platform admin with "Allow AV1" on (admin settings
  `presetCodecs`):
  - `av1Save`, **"AV1: save data"** (the default): the AV1 track at **65 %** of the H.264 top
    layer, ADR 0043's behaviour.
  - `av1Quality`, **"AV1: quality"**: the AV1 track at **100 %**, the same bandwidth as H.264
    with a sharper picture.
  - `h264`, **"H.264 only"**: no AV1 track.
- **One constant per mode, in `packages/usage`** (`AV1_MODE_PERCENT = { save: 65, quality: 100 }`),
  mirrored in the helper (`AV1SavePercent`, `AV1QualityPercent`; a Go test pins both). The 65 % is
  **provisional** until the F3-style measurement on real content (ADR 0043, Consequences); tuning
  it is changing those two constants.
- **Protocol 1.17** adds `RoomSettings.av1QualityPresets`: the presets among `av1Presets` on
  "AV1: quality". The helper already reads the room's settings before publishing (and keeps them
  for a live preset change), so the mode reaches it without a new round trip; `AV1PercentFor`
  picks the percent, `WithAV1` builds the AV1 layer at it, and the rate controller's split
  (ADR 0043: each track gets its share of the total in proportion to its target) follows the
  larger AV1 target as is. A preset change while live rebuilds the AV1 layer at the new preset's
  mode.
- **The meter** counts an AV1 viewer at the stream's preset mode (`av1ModeFor` from the room's
  settings), join included. The admin panel shows, per preset, an hour of one top-layer viewer on
  H.264, on AV1 save data and on AV1 quality; `presetViewerKbps(preset, choice, cap)` gives the
  per-viewer bitrate for the cost calculator.
- **Compatibility.** The value before this change was `auto` (AV1 when the viewer decodes it). It
  reads and is accepted as `av1Save`: stored settings convert lazily when read (platform_settings
  holds JSON, no D1 migration) and are written back as `av1Save` on the next save; an admin client
  that still sends `auto` gets `av1Save`. A helper before 1.17 ignores `av1QualityPresets` and
  sends 65 %.

## Consequences

- With "AV1: quality" the streamer uploads a full second copy of the top layer (8 Mbit/s more at
  Game, 1080p60, instead of 5.2), so the room's `maxBitrateKbps` keeps capping the H.264 track
  only and the AV1 track gets the same share of its own target (ADR 0043).
- AV1 quality viewers cost the same egress as H.264 viewers: choosing it trades the saving for
  picture quality, which the admin panel's per-mode cost line makes visible.
- The meter follows the settings the room last read while the helper keeps the percent it started
  with (or switched preset with), so a mode changed during a live stream can be billed at the new
  mode until the stream restarts; a helper before 1.17 on "AV1: quality" is billed at 100 % while sending
  65 % (an overestimate, the safe direction for the budget).
- Measuring F3 may move the save percent (and could show that "quality" deserves more than 100 %
  for high motion); both are one constant per side.
