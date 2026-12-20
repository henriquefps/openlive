# 0033. Domain of the maintainer's instance: a subdomain of the maintainer's own domain

- Status: Accepted
- Date: 2026-10-27
- Source: Henrique's decision of 2026-10-27; PLANO.md §26 decision 33, §17.1, §19

## Context

PLANO.md §21 asks to confirm the name and the domain at the end of Phase 0, and §26 "Ainda em
aberto" item 2 left the domain open. The domain also decides the e-mail sender, because Resend
only sends to addresses other than the account owner's from a verified domain (Phase 0 report
§5).

## Decision

The maintainer's instance runs on an `openlive.` subdomain of a domain the maintainer already has
on Cloudflare (written `openlive.example.com` in these documents). The product name stays
**Openlive** ([ADR 0010](0010-product-name-openlive.md)).

- Discord OAuth redirect in production: `https://openlive.example.com/api/auth/discord/callback`.
- Suggested magic-link sender: `login@openlive.example.com` or `no-reply@example.com`, once the
  domain is verified in Resend.

## Consequences

- Self-hosted instances still default to `*.workers.dev`; a custom domain stays optional for them.
- The domain (or the subdomain) must be verified in Resend before e-mail reaches anyone but the
  account owner.
- A trademark check of the name is still open.
