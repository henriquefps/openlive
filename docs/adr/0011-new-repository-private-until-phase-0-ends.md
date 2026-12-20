# 0011. New repository, private until the end of Phase 0, then public

- Status: Superseded by [0057](0057-develop-in-the-public-repository.md)
- Date: 2026-10-25
- Source: PLANO.md §26 decision 11; §19

## Context

Phase 0 is a set of throwaway technical proofs. The project is meant to be open source (ADR 0006).

## Decision

A new repository, `openlive`, **private during Phase 0** so experiments can be tried and discarded
freely, and **public afterwards**, with the AGPL-3.0 `LICENSE`, README, self-host guide and the
contribution policy in place when it opens. Layout: `apps/web`, `apps/api`, `helper/`,
`packages/protocol`, `docs/` (including these ADRs) and `.github/workflows/`; pnpm workspaces for
TypeScript and an independent Go module.

## Consequences

- Going public is blocked on the contribution policy (CLA or assignment) and the name/domain check.
