# 0020. Streamer upload: per-preset requirement, upload test, recommended preset and warning

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 20 (default adopted, no objection); §9.5 "Upload de quem transmite"

## Context

The streamer needs enough **upload**, which varies a lot between connections (often far less than
download). A high preset on a weak uplink freezes the image for everyone.

## Decision

- The preset picker shows each preset's **upload requirement**: its bitrate plus the simulcast
  layers, plus 30 % headroom (1440p60 at 12 Mbit/s with the medium and low layers needs about
  22 Mbit/s).
- An **upload test** runs in `openlive doctor` and on the first stream, is saved, and is repeated
  from time to time.
- The picker marks the largest preset that fits as **recommended** and warns when a larger one is
  chosen.
- While streaming, bandwidth estimation lowers the bitrate under congestion; a large or lasting
  reduction shows a discreet "Unstable network, quality reduced".

## Consequences

- This was a proposed default that Henrique did not object to, rather than an explicit choice.

## Evidence

Phase 0 P5 ([report §2](../phase0-report.md#p5-keyframes-on-demand-and-live-bitrate)): `nvh264enc` changes bitrate live with no restart, and pion
GCC adapts in 0.4–0.8 s but recovers slowly and **stops updating with a 200 ms queue and NACK**.
The in-stream adaptation therefore needs a watchdog (report §4, risk 1).
