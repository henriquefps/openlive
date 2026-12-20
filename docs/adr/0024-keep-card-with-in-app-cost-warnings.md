# 0024. Keep the card on the Cloudflare account; in-app cost warnings are mandatory

- Status: Accepted
- Date: 2026-10-26
- Source: PLANO.md §26 decision 24; §15 brake 4

## Context

Phase 0 P8 found that Realtime is billed above the free 1,000 GB at $0.05/GB and **never
blocked**, and a card on file receives the charge.

## Decision

Keeping the card on the account is accepted, provided the app shows **cost warnings inside its own
interface**: at 70 %, 90 % and 100 % of the quota, plus the estimated cost above it. The
quota-end block (ADR 0005) and these alerts are therefore **mandatory**, not optional.

## Consequences

- The usage meter must be good enough to drive the warnings, and is reconciled with Cloudflare's
  real usage.

## Evidence

Phase 0 P8 ([report §2](../phase0-report.md#p8-realtime-on-the-free-plan-and-reading-real-egress)): no paid plan needed; billing above 1,000 GB without a block;
real egress readable per minute through GraphQL Analytics with ~2 minutes of delay. Whether
Realtime needs a card at all is unproven, because this account already has one (report §5).
