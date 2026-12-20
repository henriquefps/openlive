# 0012. Guests only watch until someone grants them streaming

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 12; §6.4.4 and §6.4.5

## Context

Spaces have four roles: owner, admin, member and guest. Guests are invited people outside the
regular group.

## Decision

A guest **only watches** until an owner, an admin **or the person who invited them** grants the
permission to stream. The grant can apply to one room (`room_access.can_stream`) or to the space
(promotion to member, admins only), can have an expiry ("today only"), and can be revoked at any
time; revoking ends a stream in progress. An invite can carry the permission only if the inviter
can grant it. If the inviter leaves the space, their grants stay valid and admins manage them; the
`audit_log` records who granted what.

## Consequences

- The rule lives in the single `can(actor, action, resource)` function and is tested against the
  permission matrix (§6.4.4, §6.4.10).
- Default adopted without an explicit decision: members can invite guests, only admins invite
  members (configurable per space).
