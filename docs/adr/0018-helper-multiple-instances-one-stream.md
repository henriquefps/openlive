# 0018. Helper pairs with several instances but streams to one at a time

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 18; §9.5 "Várias instâncias"

## Context

With self-hosting (ADR 0001), one person can belong to groups on different instances.

## Decision

The helper can be **paired with several instances**, with one token per instance, and each
instance's site sees only its own pairing. It **streams to one instance at a time**: while it is
live on one, stream requests from another are refused with `helper_busy`, and the site shows "Your
helper is streaming on another instance".

## Consequences

- Hub commands target a single device and stream (`docs/PROTOCOL.md`).
- The plan does not say why one stream at a time; capture and upload limits are the implied
  reasons but are not stated.
