# 0043. AV1 as a second track with the top layer only, off by default

- Status: Accepted; the per-preset choice is refined by [0046](0046-av1-modes.md) (AV1 modes)
- Date: 2026-10-28
- Source: Task A2; PLANO.md §8.3 (codecs), §8.2 (presets); builds on ADRs 0028, 0030, 0040

## Context

AV1 needs about a third less bitrate than H.264 for the same picture, and egress is what an
instance pays for (ADR 0027). NVENC encodes AV1 on RTX 40 cards and newer (`nvav1enc`), VA-API on
recent AMD and Intel GPUs (`vaav1enc`, `vaav1lpenc`). Not every viewer decodes it: older iPhones
and some browsers have no AV1 decoder, so H.264 has to stay.

Three designs were on the table: (a) one simulcast track whose top encoding is AV1 and lower ones
H.264, (b) a second simulcast track in AV1 beside the H.264 one, each viewer pulling the one its
browser decodes, (c) AV1 alone while every viewer decodes it. We measured what the Cloudflare
Realtime SFU accepts from pion (the helper) against the **dev** Realtime app, through `wrangler
dev` and the real proxy routes, with headless Chrome viewers (`helper/e2e/viewer.mjs`), on
2026-10-28:

1. **An AV1 track is accepted.** The SFU answered an offer with an AV1-only m-section (payload type
   45, RTX 46) beside the H.264 simulcast one, and forwarded it: Chrome's `getStats` reported
   `video/AV1`, 1920x1080, decoding at the helper's rate; PLIs reached the helper's AV1 encoder.
2. **Layer switches inside an AV1 simulcast track do not work.** With AV1 in three rids (f, h, q),
   the first pull played the top layer; after `tracks/update` to `h` the SFU sent a FIR on the
   helper's `ah` encoding every second, the helper answered each with a key frame in
   3–19 ms, and the SFU never forwarded `h` (Chrome kept decoding `f`, then stalled). H.264 layer
   switches on the same publication took 336–730 ms.
3. **The SFU does not negotiate the AV1 Dependency Descriptor.** Chrome-style SFUs find AV1 switch
   points through it. The helper offered `https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension`
   on both video m-sections; the SFU's answer kept mid, rid, repaired-rid and transport-cc and
   dropped it, so the helper cannot send it and the SFU cannot switch AV1 layers.
4. **One track per AV1 layer does not fit:** H.264 simulcast, three AV1 tracks and the audio are 5
   tracks, and the SFU takes at most 4 per `tracks/new`.

(a) depends on per-rid payload types and on the same AV1 switching that fails in 2; (c) needs the
helper to republish whenever a viewer without AV1 arrives, and every viewer to pull again.

## Decision

- **A second video track, `<prefix>-video-av1`, with the top layer alone** (no simulcast): the
  same size and frame rate as H.264's `f`, at **65 %** of its bitrate (`AV1BitratePercent`,
  `AV1_BITRATE_PERCENT`; an assumption to measure on real content, see below). It shares the msid
  stream with the audio (ADR 0026), so either video plays in sync.
- **A viewer on AV1 watches the top layer.** The web asks for `codec: av1` when
  `RTCRtpReceiver.getCapabilities('video')` lists `video/AV1`; the Worker pulls the AV1 track only
  for a pull that starts on the top layer, where the room allows AV1 for the stream's preset, and
  answers with the codec it pulled. Any other layer (Automatic stepping down, a quality picked by
  hand, economy mode's middle layer, the hover pre-pull on `q`) comes from the H.264 track: on an
  AV1 pull, leaving the top layer is a new pull, not `PUT .../layer`. A viewer stays on H.264
  after that until it pulls again.
- **Fallback.** A stalled AV1 pull (the watchdog's retry) is pulled again in H.264; when not a
  single frame was decoded, the decoder is what failed, and the tab asks for H.264 from then on
  (session storage).
- **Off by default.** The platform admin's "Allow AV1" turns it on, then each allowed preset is
  "Automatic (AV1 when the viewer supports it)" (the default) or "H.264 only" (since ADR 0046:
  "AV1: save data", "AV1: quality" or "H.264 only"). The rooms get the
  result as `RoomSettings.av1Presets` (protocol 1.14); spaces and rooms cannot widen it.
- **The helper publishes the AV1 track** when the room's `av1Presets` has the preset (`--av1
auto`, the default; `on` and `off` force it) and the H.264 encoder's family has an AV1 encoder:
  NVENC → `nvav1enc`, VA-API → `vaav1enc` (`va-lp` → `vaav1lpenc`). x264 has none (a software AV1
  encoder beside the H.264 layers does not hold 1080p60). The choice is made at the start; a
  preset change keeps the tracks. The Worker accepts one video track per codec, one of them H.264.
- **Encoder rules as for H.264** (ADR 0030): CBR, ultra-low-latency tune, no B-frames, the fixed
  VBV, the 10 s fallback GOP, a key frame on every PLI/FIR (rate-limited per layer as before),
  live bitrate changes. `av1parse` hands pion one temporal unit per buffer (OBU stream); NVENC
  repeats the sequence header on every key frame, which `doctor` checks.
- **Cost.** The meter counts an AV1 viewer at 65 % of the top layer, its join too; the admin panel
  shows an hour of a top-layer viewer in both codecs. The upload is not billed (ingress is free),
  but the streamer sends the AV1 copy on top: ~5.2 Mbit/s more at 1080p60. The rate controller
  splits its total between the tracks in proportion to their targets, and the room's
  `maxBitrateKbps` stays the H.264 track's figure, the AV1 track getting the same share of its own.

## Consequences

- The saving is on the layer most viewers watch; a viewer that needs a lower layer pays H.264's
  rate for it. If the SFU ever negotiates the Dependency Descriptor, the AV1 track can become
  simulcast (the helper keeps the code path: AV1 layers carry their wire rid in `WireRID`).
- **To measure with Henrique (F3-style):** the 65 % on real content (games, text, video), AV1
  decode cost on low-end laptops and phones, and VA-API AV1 on real AMD/Intel hardware (only the
  pipelines and element settings are unit-tested; the development machine has an RTX 4080).
- `doctor` lists the AV1 encoders and runs an encode test per family. On pure noise NVENC AV1 is at
  its highest quantizer (~16.5 Mbit/s at 1080p60 whatever the target); on the SMPTE pattern it
  held the target (4.95 Mbit/s for 5.2).
- Clients before 1.14 ask for no codec and keep H.264; a helper before 1.14 publishes no AV1 track.
