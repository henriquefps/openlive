# 0026. Lip sync in the viewer: audio and video in one msid stream

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 2 (affects PLANO.md §10 "Áudio no player")

## Context

PLANO.md §21 requires app audio in sync. The SFU hands the pulled audio and video tracks to the
browser in **different msid streams**, so the browser does not synchronise them.

## Decision

Before `setRemoteDescription`, the viewer rewrites the SDP so the pulled audio and video share
**one msid stream**, and the browser lip-syncs them, always.

## Consequences

- Costs about 60 ms of video latency, still well under the 300 ms target.
- SDP munging is a viewer-side workaround that must be re-checked if the SFU's SDP changes.
- The per-room "lowest latency" toggle that skipped the rewrite was removed 2026-10-27: not
  needed, and changing it pulled the stream again on the same session, which exposed a re-pull
  bug (stale receivers asking for keyframes; fixed in the same change).

## Evidence

Phase 0 P7 ([report §2](../phase0-report.md#p7-latency-quality-window-capture-av-sync)): audio arrives **+72 ms late** by default; with both tracks in
one stream it is **−5 ms**. Glass-to-glass latency goes from 102 / 115 ms (median / p95,
1080p60) to 166 / 189 ms with lip sync on.
