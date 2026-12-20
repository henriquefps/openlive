# 0030. Every PLI/FIR forces an IDR; fixed VBV; longer GOP

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 6 (affects PLANO.md §8.4 and §9.2)

## Context

PLANO.md §8.4 already plans keyframes on demand with a long fallback GOP (4–10 s). Phase 0
measured how the SFU and NVENC behave, which turns this into concrete encoder rules.

## Decision

- **Every PLI/FIR forces an IDR** in the encoder, rate-limited and coalesced.
- **Keep the VBV size fixed** when changing bitrate live.
- Use a **longer GOP or intra refresh**, now that keyframes come on demand, to remove the periodic
  quality pulses.

## Consequences

- Join time no longer depends on the GOP length.
- The SFU's own PLI rate limit (~1 per second per track) bounds how often IDRs are forced.

## Evidence

Phase 0 P5 ([report §2](../phase0-report.md#p5-keyframes-on-demand-and-live-bitrate)): forcing an IDR on every PLI/FIR takes the media part of first
frame from a median of **3.4 s** (one GOP) to **0.14 s**; NVENC emits the IDR 13 ms (median) after
the request. The SFU does not generate a PLI on subscriber join; it relays the subscriber's,
merged to one per join. `nvh264enc` changes bitrate with no restart and no IDR, but changing the
VBV size at the same time forces one. P7: periodic keyframes
pulse the quality every GOP because the VBV is 2 frames.
