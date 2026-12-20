# 0001. Self-host first

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 1; reasoning in §1 (principle 5) and §17.1

## Context

Realtime egress is the main cost, and Cloudflare gives 1,000 GB of free Realtime egress per month
per account. A single shared instance would make whoever runs it pay every group's bandwidth.

## Decision

Each group deploys Openlive to **its own Cloudflare account**, with its own free quota. A
self-host guide takes someone with no Cloudflare experience from zero to a working instance
(Realtime app and TURN key, Discord OAuth app, e-mail provider, `pnpm setup`, then the admin
onboarding). Updating is `git pull` + `pnpm deploy`. The same helper binary works with any
instance, because the address comes from pairing.

## Consequences

- The maintainer pays no one's bandwidth; each instance stays within its own free tier in normal
  use.
- Setup must be scripted and documented well enough for a non-expert (§17.1).
- The code is still multi-tenant (every row belongs to a space, §18), so one instance can serve
  several groups with their own quotas and limits.

## Evidence

Phase 0 P8 ([report §2](../phase0-report.md#p8-realtime-on-the-free-plan-and-reading-real-egress)): Realtime needs no paid plan; Cloudflare e-mail to arbitrary
recipients needs Workers Paid, so the guide defaults to an external provider (Resend); R2 likely
needs a card; the "Deploy to Cloudflare" button cannot handle the monorepo or create Realtime
apps, so `pnpm setup` does it (report §3, change 9).
