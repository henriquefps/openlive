# 0015. Everything in the repository is in English

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 15; §19.1

## Context

The plan itself is in Portuguese, but the project is meant to become public and possibly a
product.

## Decision

Everything that goes into the repository is in **English**: identifiers, tables and columns, API
routes and parameters, WebSocket message types, track and event names, configuration and feature
flag keys, comments, log messages, commits, branch names, PR titles and bodies, and documentation
(README, `PROTOCOL.md`, ADRs, self-host guide, CHANGELOG). API error codes are English
identifiers. PLANO.md stays in Portuguese.

## Consequences

- Portuguese UI text in the plan is only illustration; the default text is the English equivalent
  (ADR 0016).
- The plan does not spell out a reason beyond the rule itself.
