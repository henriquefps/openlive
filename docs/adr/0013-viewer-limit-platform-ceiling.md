# 0013. Viewer limit: a platform ceiling that lower levels can only reduce

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 13; §6.4.6 and §15 brake 0

## Context

Viewers consume egress, which is the free 1,000 GB. The viewer limit is the main cost brake: with
it, a stream's maximum cost is predictable (slots × bitrate × time).

## Decision

The **platform admin** sets the ceiling (default 6 viewers per stream). Each level below can only
**reduce** it: space (owner or admin), room (owner or admin), and stream (the streamer). Before the
Worker creates an SFU receiving session it asks the `RoomDO` for a **slot**, which is a lease with
a heartbeat released about 30 s after the viewer disappears. The streamer can open an extra slot,
always within the platform ceiling. Multi-view takes one slot per stream watched.

## Consequences

- Counting is exact because the Durable Object processes one event at a time.
- The streamer always sees how many slots are used and who is watching.
- A full stream offers a queue (ADR 0009). The protocol names for the slot lease are in ADR 0031.

## Evidence

Phase 0 P6 and P7b (report §2): billed
egress per viewer is ~1.4–1.6× the bitrate, and each short viewer session costs ~17.6 MB more, so
"slots × bitrate" understates the cost (ADR 0027).
