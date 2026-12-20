# Phase 0 report (Linux)

Status on 2026-10-27. Covers proofs P1 and P4–P8 from PLANO.md §21, all merged into `main`
(PRs #1–#7). The proofs' throwaway code and raw data are not kept in the repository; this report
keeps their results. P2 (Windows) and P3 (macOS) have not started.

**Update 2026-10-27 (Henrique's decisions, PLANO.md §26 decisions 25–36):** the design changes in
§3 are accepted and written into PLANO.md (ADRs 0025–0031). P2 (Windows) is deferred to the very
end of the plan, so Phase 0's exit criterion no longer waits for it and **Phase 0 is closed**
(ADR 0032). The Discord comparison of P7 is dropped (ADR 0035). The domain is a subdomain of the
maintainer's own domain (ADR 0033), and the Cloudflare account has a card on file.

Machine for every measurement: an Arch-based Linux distribution, KDE Plasma 6.8.1 Wayland, Ryzen 7 5700X3D, RTX 4080
(NVIDIA 615.78.08), PipeWire 1.6.10, GStreamer 1.28.8, go-gst v0.0.2, pion v4.2.25, Chrome 152.
Captured monitor: DP-2, 3440x1440 @ 175 Hz, SDR. Network: home link in Brazil, Cloudflare GRU.

## 1. Exit criterion verdict

PLANO.md §21: *"on Linux Wayland, 1080p60 stable at 8 Mbps and 1440p60 at 12 Mbps, latency
below 300 ms, first frame in less than 1 s, app audio in sync. P2 answered for Windows."*

| Criterion | Verdict | Evidence |
|---|---|---|
| 1080p60 stable at 8 Mbit/s | **Pass** | P4: real DP-2 capture scaled to 2580x1080, 60.0 fps captured/sent/decoded over 65 s, 0 frames dropped, 0 packets lost. 14 % of one CPU core, NVENC 7 %. |
| 1440p60 stable at 12 Mbit/s | **Pass** | P4: native 3440x1440, 60.0 / 60.0 / 59.99 fps, 0 lost (1 NACK). 46 % of one core. |
| Latency below 300 ms | **Pass, wide margin** | P7: glass to glass median / p95 **102 / 115 ms** at 1080p60 and **91 / 113 ms** at 1440p60 (~4 090 samples each). With lip sync on: 166 / 189 ms. |
| First frame in less than 1 s | **Fail as designed; pass with a design change** | P7b: "click, then connect" is 2.19 s median from the edge (best variant 1.82 s). The SFU API itself costs ~1.1 s of that and the post-renegotiate connect ~0.7 s. With the connection made before the click, click → frame is **37 ms** (worst 56). See §3, change 1. |
| App audio in sync | **Pass with a viewer change** | P4: per-app audio isolated with `pw-link`. P7: audio is +72 ms late by default (the SFU gives audio and video different msid streams); with both in one stream it is **−5 ms**. See §3, change 2. |
| P2 answered for Windows | **Removed from the criterion** | Needs a Windows machine. Deferred on 2026-10-27 to the start of the Windows step of Phase 4, now the last step (ADR 0032). |

**Overall:** the Linux part of Phase 0 is done. Every technical risk it was meant to remove is
either removed or has a known, measured mitigation. The one target the pipeline cannot meet as
designed (first frame < 1 s) is met by changing when the viewer connects, not by changing the
stack. ~~Phase 0 is not formally closed until P2 is answered.~~ With P2 moved out of the
criterion (ADR 0032), Phase 0 is closed.

**Proposed handling of the open P2:** start the parts of Phase 1 that don't depend on capture
(monorepo, CI, protocol package, D1 schema, permission matrix, i18n) now, and run P2 before
Phase 3/4 work on the Windows backend. This deviates from "no phase starts before the previous
exit criterion" in §21. The scaffolding started on 2026-10-27 under Henrique's overnight go-ahead
to keep advancing the plan. It is all reversible, so he can stop or reshape it (see §5).
Superseded on 2026-10-27: Henrique deferred Windows to the end, so Phase 1 no longer deviates
from §21.

## 2. Results by proof

### P8: Realtime on the free plan, and reading real egress

- Realtime needs **no paid plan**. The SFU app and TURN key were created with no billing prompt.
  Whether it needs a card on file is unproven, because this account already has one. Henrique
  confirmed on 2026-10-27 that a card is on file, so this account cannot answer it; for
  self-hosters without a card the question stays open (PLANO.md §27).
- Above the free 1,000 GB/month, Realtime is **billed at $0.05/GB, never blocked**. The product's
  own block at 100 % of quota (§15, brake 4) is the only real stop.
- Real egress is readable through GraphQL Analytics (`callsUsageAdaptiveGroups`,
  `callsTurnUsageAdaptiveGroups`): per app, session, track and minute, 32 days of retention,
  **~2 minutes of delay** (measured in P7b). The token needs Account Analytics: Read.
- Cloudflare e-mail to arbitrary recipients needs Workers Paid, so the magic link uses an
  external provider (Resend) by default. R2 likely needs a card. The Deploy button does not fully
  support monorepos and cannot create Realtime apps.

### P1: pion → SFU → browser through a Worker

- Works. A pion publisher with one `tracks/new` and a browser pulling through the same Worker,
  1080p30, 0 loss.
- API facts: no "close session" endpoint (use `tracks/close` with `force: true`); `status: active`
  does not mean media is flowing; errors arrive at three levels; TURN URLs on port 53 must be
  stripped for browsers.

### P5: keyframes on demand and live bitrate

- Forcing an IDR on every PLI/FIR takes the media part of first frame from a median of 3.4 s
  (one GOP) to **0.14 s**. The IDR leaves NVENC 13 ms (median) after the request.
- The SFU does **not** generate a PLI when a subscriber joins. It relays the subscriber's,
  merged to exactly one per join, and rate-limits to ~1 per second per track.
- `nvh264enc` changes bitrate while playing, with no restart and no IDR. The viewer sees the new
  rate within 0.1–0.4 s. Changing the VBV size at the same time forces an IDR, so keep it fixed.
- pion GCC adapts to a bottleneck in 0.4–0.8 s, but it is conservative and recovers slowly
  (0.8 → 3 Mbit/s in 18 s). **With a 200 ms queue and NACK retransmissions it stops updating
  entirely** (open risk, §4).

### P6: simulcast

- pion publishes three layers (f/h/q) as one simulcast track in one `tracks/new`. It needs a
  small interceptor to write the `mid` and `rtp-stream-id` header extensions; without them the
  SFU never sees the track.
- Each viewer switches layers with `tracks/update`, **with no renegotiation**, in a median of
  **311 ms**, with no visible freeze. The SFU sends a FIR to the new layer itself.
- The SFU's own automatic switching (`asciibetical`) starts every viewer on the lowest layer for
  20–40 s and probes into freezes near the limit. Recommended policy: client-side ABR,
  `priorityOrdering: none`, `ridNotAvailable: asciibetical` always.
- Only the layer a viewer receives is billed. **Billed egress is ~1.4–1.6× what Chrome counts**,
  and a tab that vanishes costs ~10–15 s more of its layer. Under congestion the SFU keeps
  pushing (and billing) far more than the link carries.

### P4: Wayland capture, NVENC and per-app audio

- xdg-desktop-portal ScreenCast + PipeWire DMA-BUF → GL → `cudaupload` → `nvh264enc`, all
  in-process with go-gst. `max-framerate=60/1` on the source is honoured; without it KWin
  delivers up to the monitor refresh (175 Hz). The CPU-only path cannot hold 60 fps at 1080p.
- The restore token works (no dialog, Start in 4–13 ms) and rotates on every Start. **It can
  silently restore a different output** if the original one is gone.
- Per-app audio works: `pw-record` with `node.autoconnect=false`, linked to the app's output
  ports with `pw-link`. Other apps stay out.
- **GStreamer's PipeWire audio elements (plus a null sink) stalled the whole PipeWire graph
  twice**, including KWin screencasts. The helper must use libpipewire for audio.

### P7: latency, quality, window capture, A/V sync

- Latency: see the verdict table. About 35–48 ms is the source rendering and KWin's screencast,
  3–8 ms encoding, ~50 ms the two internet legs, SFU, jitter buffer and decode.
- Quality (VMAF, received = sent bit for bit): **code and text 96.3 at 1080p60 / 8 Mbit/s and
  98.3 at 1440p60 / 12 Mbit/s**, visually sharp. Full-screen fast motion with fine texture is
  50–57: soft. Periodic keyframes pulse the quality every GOP because the VBV is 2 frames.
- Window capture works, including off-screen and covered windows. **A minimized window keeps
  sending live frames**: KWin gives no paused signal. A resize stalls `pipewiresrc` until the
  branch is restarted. Window close ends the stream cleanly.
- The Discord side-by-side comparison is **dropped** (decided 2026-10-27, ADR 0035): Henrique
  cannot run it. Openlive's own latency numbers above stand as P7's result. The comparison needs Go
  Live working and a second Discord account; it can be run later.

### P7b: first frame with the Worker on the edge

- Deploying the Worker to the edge saves only 70–230 ms. Median first frame: 2.19 s (`join`
  flow), best variant 1.82 s (prefetch on hover).
- The SFU control API is the floor, even from GRU: `sessions/new` ~220 ms, pull `tracks/new`
  ~430 ms, `renegotiate` ~460 ms, then ~680 ms to `connected` over a 34 ms RTT path.
- With a connection made before the click, click → frame is **37 ms**.
- **Each short viewer session is billed ~17.6 MB** (162 sessions, ~3–4 s each), about 13 s of
  extra stream. The cause is not found; closing the tracks first didn't change it.
- The temporary Worker `openlive-p7b-ttff` was deleted and verified gone (API 10007, URL 404).

## 3. Design changes for PLANO.md

~~None of these is applied to PLANO.md yet. Each one is a proposed edit to the section named.~~
**Applied on 2026-10-27** after Henrique accepted them: each change is now in the PLANO.md section
named and in §26 (decisions 25–31 with ADRs 0025–0031; changes 4 and 7–10 as decision 36, with
the e-mail part of change 9 as decision 34 / ADR 0034).

1. **Viewer connects before the click (§8.4, §10, §11 "Proxy do SFU").** The room page opens one
   SFU session per viewer per room and finishes the DTLS connect while the grid is shown. A click
   then pulls on the connected session. Options for the last step, to measure in Phase 2: pull
   on click (estimate ~1.1 s, not measured), pull on hover, or pre-pull visible streams at the
   `q` layer and switch up with `tracks/update` (37 ms + ~311 ms). Pre-pulling costs egress, so
   it must go into the cost calculator (§15.1) and the viewer limit (§6.4.6).
2. **Lip sync in the viewer (§10 "Áudio no player").** Put the pulled audio and video in one
   msid stream (SDP munging before `setRemoteDescription`). Costs ~60 ms of video latency. A
   per-room "lowest latency" toggle can skip it for games. (The toggle was removed on
   2026-10-27, ADR 0026.)
3. **Cost model (§15, §15.1).** Use ~1.5× the layer bitrate for billed egress, plus ~15 MB per
   viewer join at 1080p60, until both overheads are explained. Per-minute GraphQL data with
   ~2 min delay is good enough for the near-real-time meter. The `RoomDO` must store the
   Realtime `sessionId`s it creates so egress can be reconciled per space.
4. **Viewer leaves cleanly (§11).** `pc.close()` on `pagehide`, plus `sendBeacon` → Worker →
   `tracks/close` with `force: true`.
5. **Simulcast policy (§8.2).** Client-side "Automatic" from `getStats()`, start on the high
   layer, `priorityOrdering: none`, `ridNotAvailable: asciibetical`. Simulcast is one track with
   three encodings, not separate tracks.
6. **Helper media rules (§9.2, §9.3).**
   - Every PLI/FIR forces an IDR (rate-limited, coalesced). Keep the VBV fixed when changing bitrate.
   - Longer GOP or intra refresh, now that keyframes are on demand (removes the quality pulses).
   - Do not trust pion GCC alone: add a watchdog that cuts the bitrate on sustained loss when the
     estimate doesn't move, and evaluate RTX or a larger feedback history (see risk 1).
   - Write the `mid`/`rtp-stream-id` header extensions for simulcast.
   - Pin `max-framerate` on the PipeWire source; restart the source branch on a size change; a
     watchdog for a source that never negotiates.
   - Audio through libpipewire, never GStreamer's PipeWire audio elements.
7. **Portal restore token (§8.5, §9.5).** Save the rotated token after every Start. Check what
   was restored against what the user chose (output name/size or window) and always show what is
   being shared.
8. **"Paused" source on KDE (§8.5).** Minimize is not visible in the stream. Ask the compositor
   (KWin scripting / D-Bus) for the window state; "content unchanged for N s" only as a fallback.
9. **Free-tier and setup (§15, §17).** E-mail through Resend by default (Cloudflare e-mail needs
   Workers Paid). Either make R2 optional or state "card required, $0 within the free tier". The
   Deploy button can't do the monorepo or create Realtime resources, so `pnpm setup` does.
10. **Secrets before traffic (§17).** Set secrets in the first upload or with `wrangler versions`
    before routing, so the first requests don't hit a version without them.

## 4. Open risks

| # | Risk | Where found | Next step |
|---|---|---|---|
| 1 | pion GCC freezes under a 200 ms queue with NACK, which is a typical bufferbloated home uplink | P5 | Re-test on a real link; patch the feedback history or add RTX; bitrate watchdog in the helper (Phase 3) |
| 2 | First frame needs pre-connect; "add a track to a connected session" not measured | P7b | First measurement of Phase 2 |
| 3 | Billed egress overheads: ~1.4–1.6× per viewer, ~17.6 MB per join, heavy billing under congestion | P6, P7b | Small dedicated test (sessions held 5/30/60 s, close the whole session); use the safe numbers in the calculator meanwhile |
| 4 | Restore token restores another output silently | P4 | Check and show the source in the helper |
| 5 | Minimized window keeps streaming; resize stalls the source | P7 | Compositor query; branch restart on resize |
| 6 | 1440p GL path uses 37–46 % of one core, cause unknown | P4 | Profile in Phase 3 |
| 7 | Fast full-screen motion is soft at 8–12 Mbit/s H.264 | P7 | Test AV1 / higher bitrate for the "Jogo" preset (Phase 5) |
| 8 | Only one region measured (GRU); SFU API latency may differ elsewhere | P7b | Repeat from a US/EU host when available |
| 9 | Windows and macOS capture are unproven | P2, P3 | Needs the machines. Windows is now last (ADR 0032); P3 at the start of Phase 4 |

## 5. What needs Henrique

State on 2026-10-27, after Henrique's decisions (struck items are resolved):

- ~~**P2 (Windows)** and later **P3 (macOS)**: access to the machines, and agreement to start the
  capture-independent parts of Phase 1 before P2 is answered.~~ Windows is deferred to the end
  (ADR 0032); P3 waits for Phase 4.
- ~~**Discord comparison (P7)**: ~10 minutes with Go Live working and a second account.~~ Dropped
  (ADR 0035).
- **CLA / contribution policy, name and domain**: §21 asks for these at the end of Phase 0,
  before the repository goes public. Name and domain are decided (Openlive, a subdomain of the
  maintainer's domain, ADR 0033). Still open: the CLA and a trademark check.
- **Phase 1 accounts and secrets**: Discord OAuth app with the local and
  production redirects, Resend domain verification and sender (the sending-only API key exists),
  and a Cloudflare API token for CI.
- ~~**Card check (P8)**~~: a card is on file, so this account cannot answer "Realtime with no
  card"; it stays open for self-hosters without one.
- ~~**Review the design changes in §3** before they are written into PLANO.md.~~ Accepted and
  applied.
