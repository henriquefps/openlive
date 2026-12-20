# 0025. The viewer connects to the SFU before the click

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 1 (affects PLANO.md §8.4, §10, §11 "Proxy do SFU")

## Context

PLANO.md §16 targets a first frame in under 1 s. The planned flow is "click, then connect":
create an SFU session, pull the tracks, renegotiate, then wait for DTLS to connect.

## Decision

The room page opens **one SFU session per viewer per room** and finishes the DTLS connect while
the grid is shown. A click then pulls the stream on the already connected session. The last step
is measured in Phase 2 among three options: pull on click, pull on hover, or pre-pull the visible
streams at the `q` simulcast layer and switch up with `tracks/update`.

## Consequences

- Pre-pulling costs egress, so it must go into the cost calculator (ADR 0002) and the viewer limit
  (ADR 0013).
- "Add a track to an already connected session" has not been measured yet; it is the first
  measurement of Phase 2 (report §4, risk 2).
- The plan's first-frame target is met by changing when the viewer connects, not by changing the
  stack.

## Evidence

Phase 0 P7b ([report §2](../phase0-report.md#p7b-first-frame-with-the-worker-on-the-edge)): "click, then connect" takes **2.19 s** median from the edge (best
variant 1.82 s). The SFU API costs ~1.1 s of that (`sessions/new` ~220 ms, pull `tracks/new`
~430 ms, `renegotiate` ~460 ms) and the connect ~0.7 s. Deploying the Worker to the edge saves
only 70–230 ms. With the connection made before the click, click → frame is **37 ms** (worst
56 ms). P6: a layer switch with `tracks/update` takes a median of
311 ms with no renegotiation.
