# 0005. Block new streams when the monthly quota runs out

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 5; §15 "Freios de custo", brake 4

## Context

The product's promise is to fit in the free tier in normal use (§1, principle 7). The usage meter
is an estimate (slots × bitrate × time).

## Decision

At 100 % of the monthly quota, **new streams are blocked** until the billing month turns over.
Streams in progress get a warning and end after a grace period (default 10 minutes). To absorb
estimation error, the block uses a safety margin (for example, block at 95 % of the estimate),
and the estimate is checked against Cloudflare's real usage when possible. The admin can switch
to "alerts only" in the panel. The billing month follows the Cloudflare account's cycle, set at
onboarding.

## Consequences

- The cost brakes (meter, alerts at 70 % and 90 %, economy mode above 90 %, block) are part of
  the product, not a later tweak.
- ADR 0024 makes this block and the in-app alerts mandatory.

## Evidence

Phase 0 P8 ([report §2](../phase0-report.md#p8-realtime-on-the-free-plan-and-reading-real-egress)): above 1,000 GB Realtime is billed at $0.05/GB and is never
blocked, so this product block is the only real stop. Real egress is readable through GraphQL
Analytics per minute with ~2 minutes of delay, enough to reconcile the estimate.
