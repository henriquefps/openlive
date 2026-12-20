# 0035. No side-by-side comparison with Discord in Phase 0

- Status: Accepted
- Date: 2026-10-27
- Source: Henrique's decision of 2026-10-27; PLANO.md §21 (P7), §26 decision 35; Phase 0 report
  §2 (P7)

## Context

Phase 0 proof P7 asked for real latency and quality "compared with Discord, side by side". The
Openlive measurements were done, but the Discord half needs Henrique streaming with Go Live and a
second account, which he cannot run.

## Decision

The Discord side-by-side comparison is **dropped**. Openlive's own latency and quality numbers
stand as P7's result.

## Consequences

- There is no measured claim that Openlive beats Discord; only the absolute targets of PLANO.md
  §8.4 and §16 are checked.
- The comparison can still be run later by someone with Go Live working and a second account.

## Evidence

Phase 0 P7 ([report §2](../phase0-report.md#p7-latency-quality-window-capture-av-sync)): glass to glass median / p95 of 102 / 115 ms at 1080p60 and
91 / 113 ms at 1440p60.
