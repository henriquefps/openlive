# 0034. Magic-link e-mail goes through Resend by default

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §2 (P8) and §3 change 9; PLANO.md §26 decision 34, §15, §17.1 (resolves
  §26 "Ainda em aberto" item 3)

## Context

PLANO.md §26 left the default e-mail provider for the magic link open, depending on whether
Cloudflare's own e-mail sending would do.

## Decision

The magic link is sent through **Resend** by default. The provider stays behind a small interface
so another one can be added.

## Consequences

- Each instance needs a Resend API key (sending access only) as a secret (`RESEND_API_KEY`) and a
  verified sender domain to reach anyone but the Resend account owner.
- Henrique's development key exists and lives only in the git-ignored `.dev.vars`; the domain is
  not verified in Resend yet.

## Evidence

Phase 0 P8 ([report §2](../phase0-report.md#p8-realtime-on-the-free-plan-and-reading-real-egress)): Cloudflare e-mail to arbitrary recipients needs Workers Paid.
