# 0040. 120 fps presets: top layer only, off by default, the SDP announces the real level

- Status: Accepted
- Date: 2026-10-27
- Source: PLANO-120FPS.md phases F1 and F2 (task H1); affects PLANO.md §8.2 and ADR 0028

## Context

PLANO-120FPS.md adds two presets above 60 fps, "Game 120" (1080p120, ~14 Mbit/s) and "Max 120"
(1440p120, ~20 Mbit/s), off by default because they cost about twice as much per viewer. The
helper pinned capture at 60 fps, the SDP always announced H.264 level 3.1 (pion's default entry),
and the platform's `maxFps` stopped at 60.

## Decision

- **Presets `game120` and `max120`** (protocol 1.8, additive enum values). Only the top simulcast
  layer runs at 120; `h` stays 720p60 and `q` 480p30, so Automatic falls to a 60 fps layer.
- **Off by default.** The platform's `maxFps` accepts 120 and stays 60 by default; at 120 the
  allowed presets gain `game120` and, from a 1440p ceiling, `max120`. Spaces and rooms can only
  remove them. The admin panel shows what each one sends, its cost per viewer, and how much the
  maximum bitrate (13 Mbit/s by default, which covers every layer and the sound) cuts its top
  layer. The web offers them only to a helper that announced protocol 1.8.
- **Capture at most the monitor's rate.** A slower monitor caps every layer at its refresh rate,
  with a warning. 120 is the ceiling on faster monitors.
- **The SDP announces the level the layers need**, the highest of them (H.264 Table A-1, never
  below 3.1): one payload type carries every simulcast layer. 1080p120 needs 5.1 and 1440p120 5.2,
  one level above PLANO-120FPS.md's table. The encoders set each layer's SPS level themselves.
- **Economy mode never keeps 120 fps** (it picks the best allowed 60 fps preset under its cap).
- **Automatic also steps down on frames the decoder drops** (≥ 10 % of a second's frames, at
  least 3), with no loss needed: a phone that cannot decode the 120 fps layer. It does not step
  down because the screen is 60 Hz: that would trade 1440p for 720p to save frames the viewer
  cannot see anyway; stats for nerds says so instead ("Your screen is 60 Hz").

## Consequences

- `@openlive/usage` holds the preset table (top layer per preset, the two lower layers, audio) the
  web's picker, upload estimate, per-viewer cost and the calculator's 1440p120 reference profile
  read.
- The room access check now reads the admin's platform ceilings (`room_limits`); it used the
  built-in defaults before, so a ceiling saved in `/admin/settings` (a higher bitrate, or 120 fps)
  never reached publishing.
- Open for F3: whether a 60 Hz viewer should get the 60 fps layer to save egress, the final
  bitrates, and Safari on iPhone at 120 fps.

## Evidence

Local, 2026-10-27, RTX 4080, `wrangler dev` with the dev Realtime app: a 1440p120 test pattern
through the real Linux pipeline was captured and sent at 120.0 fps with 0 % loss, and headless
Chrome decoded `f` at 120 fps (2560x1440), `h` at 60 and `q` at 30, with no freeze; the SFU took
the level-5.2 offer. `doctor --preset 1440p120`: NVENC 120.2 fps encoded, SPS level 5.2; x264 80
fps (does not hold it).
