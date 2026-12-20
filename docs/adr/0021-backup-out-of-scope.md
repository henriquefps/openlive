# 0021. Backup is out of scope; only D1 Time Travel

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 21; §17.1

## Context

D1 holds spaces, invites and permissions. No video is ever stored (§14).

## Decision

Openlive has **no backup of its own**. The only protection is D1's point-in-time restore (Time
Travel), mentioned in the self-host guide with the restore command.

## Consequences

- What D1 holds is easy to recreate, which is the plan's reason for accepting the risk.
