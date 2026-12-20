# 0017. Thumbnails: visible to whoever may watch; source-picker thumbnails never stored

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 17; §6.4.9 and §14

## Context

A thumbnail shows the content of someone's screen, so it needs the same access rules as the stream
itself.

## Decision

- **Stream thumbnails** (room cards): visible to anyone with permission to **watch** that stream;
  seeing one does not take a viewer slot. They live in a **private** R2 bucket, are served only by
  the Worker (`GET /api/streams/:id/thumbnail`) with a `can()` check on every request,
  `Cache-Control: private` and no permanent URLs, and are deleted when the stream ends (a Cron
  cleans leftovers). During the privacy curtain they stop, and the last one is replaced by a
  "Paused" frame.
- **Source-picker thumbnails** (all of a person's screens and windows before streaming): sent by
  the helper only to that person's own web sessions through the `UserHubDO`, and **never stored**
  (not in R2, not in the DO).

## Consequences

- Thumbnails are JPEG snapshots every 10 s rather than a video layer per card, which is also a cost
  brake (§15 brake 7).
