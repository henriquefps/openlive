# 0028. Simulcast: client-side layer selection, starting on the high layer

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 5 (affects PLANO.md §8.2)

## Context

PLANO.md §8.2 plans three simulcast layers and an "Automatic" viewer setting, and left open whether
the SFU supports simulcast and lets the viewer choose the layer (§27).

## Decision

- Simulcast is **one track with three encodings** (`f`/`h`/`q`) published in one `tracks/new`, not
  separate tracks. The helper writes the `mid` and `rtp-stream-id` header extensions.
- "Automatic" is decided **in the viewer** from `getStats()`, starting on the **high** layer, and
  switches with `tracks/update`.
- Pull with `priorityOrdering: none` and always `ridNotAvailable: asciibetical`.

## Consequences

- The viewer owns the adaptation logic; the SFU's own switching is only a fallback when a layer is
  missing.

## Evidence

Phase 0 P6 ([report §2](../phase0-report.md#p6-simulcast)): without
the header extensions the SFU never sees the track. A viewer switches layers with `tracks/update`
in a median of **311 ms**, with no renegotiation and no visible freeze; the SFU sends a FIR to the
new layer itself. The SFU's automatic switching (`asciibetical`) starts every viewer on the lowest
layer for 20–40 s and probes into freezes near the limit.
