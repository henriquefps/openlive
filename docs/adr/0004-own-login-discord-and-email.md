# 0004. Own login with Discord OAuth and e-mail magic link; no Cloudflare Access

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 4; reasoning in §6.1 and §6.4.1

## Context

Access to the site must not grant access to anything: what counts is who the person is and their
role in a space. Cloudflare Access (Zero Trust) was evaluated both in front of the whole site and
only for authentication.

## Decision

The app has **its own login**: Discord OAuth 2.0 (`identify`, plus `email` to link accounts) and
an e-mail **magic link** (15 minutes, single use, stored only as a hash, rate-limited, same answer
for known and unknown addresses). Sessions are `HttpOnly`, `Secure`, `SameSite=Lax` cookies backed
by D1. Cloudflare Access is not used in front of the app; it stays only for preview and staging
environments.

Access was rejected because Discord is not a native Access provider; inviting someone would need
the Worker to edit the Access policy through the API with a stored write token; the helper would
need a service token per device; and becoming a product would mean replacing authentication later.

## Consequences

- Roles, invites and per-room rules live in the app (ADR 0012, ADR 0013).
- The e-mail provider sits behind an interface so each instance can choose one.
- Better Auth versus a small own implementation is still open (§26 "Ainda em aberto" item 4),
  behind an `auth/` layer.

## Evidence

Phase 0 P8 (report §2): Cloudflare e-mail to arbitrary
recipients needs Workers Paid, so the magic link uses an external provider (Resend) by default.
