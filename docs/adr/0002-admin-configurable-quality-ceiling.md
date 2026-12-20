# 0002. Quality ceiling configured by the admin at onboarding

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 2; reasoning in §15.1 and §6.4.6

## Context

Viewer egress (slots × bitrate × time) is what consumes the free 1,000 GB. Higher quality and more
slots per stream spend the quota faster, and the admin needs to see that trade-off before inviting
anyone.

## Decision

The platform admin picks the ceiling in a first-run onboarding: maximum resolution and fps
(default **1440p60**), maximum bitrate (default **12 Mbit/s**), viewers per stream (default **6**)
and concurrent streams per room. A live cost calculator shows the cost of one full hour, how many
full hours fit in the free quota, an editable typical month, and two reference profiles
("Economy: 1080p60, 8 Mbit/s, 4 slots" and "Maximum: 1440p60, 12 Mbit/s, 6 slots"). Everything
can be changed later in the admin panel, next to the real usage.

## Consequences

- The calculator and the usage meter use the same formula, so the estimate and the monthly meter
  never disagree.
- Lower levels (space, room, stream) can only reduce the ceiling (ADR 0013).

## Evidence

Phase 0 P4 and P7:
1440p60 at 12 Mbit/s and 1080p60 at 8 Mbit/s are stable on Linux with NVENC, with VMAF 98.3 and
96.3 for code and text. Fast full-screen motion is soft at these rates (report §4, risk 7). P6 and
P7b found that billed egress is higher than slots × bitrate (ADR 0027), so the calculator formula
needs those overheads.
