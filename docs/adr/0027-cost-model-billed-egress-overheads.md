# 0027. Cost model: ~1.5× the layer bitrate plus ~15 MB per viewer join

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 3 (affects PLANO.md §15 and §15.1)

## Context

PLANO.md §15.1 estimates egress as slots × bitrate × time, and the onboarding calculator and the
usage meter share that formula. Phase 0 measured what Cloudflare actually bills.

## Decision

Until the overheads are explained, the calculator and the meter use:

- **~1.5× the received layer's bitrate** for billed egress per viewer;
- plus **~15 MB per viewer join** at 1080p60.

The near-real-time meter is reconciled with Cloudflare's per-minute GraphQL usage data
(`callsUsageAdaptiveGroups`, ~2 minutes of delay). The `RoomDO` stores the Realtime `sessionId`s it
creates so egress can be reconciled per space.

## Consequences

- Fewer full hours fit in the free quota than the plan's examples suggest.
- The multipliers are safe placeholders; a dedicated test (sessions held 5/30/60 s, closing the
  whole session) should replace them (report §4, risk 3).

## Evidence

Phase 0 P6 ([report §2](../phase0-report.md#p6-simulcast)): only the
received layer is billed, but billed egress is **~1.4–1.6× what Chrome counts**; a tab that
vanishes costs ~10–15 s more of its layer; under congestion the SFU keeps pushing and billing far
more than the link carries. P7b: each short viewer session is
billed **~17.6 MB** (162 sessions of ~3–4 s), about 13 s of extra stream; the cause is not found.
P8: the GraphQL data has per-app, session, track and minute
granularity.
