# 0032. Windows helper backend comes last

- Status: Accepted
- Date: 2026-10-27
- Source: Henrique's decision of 2026-10-27; PLANO.md §26 decision 32, §9.3, §21 (supersedes
  [ADR 0003](0003-os-order-linux-windows-macos.md))

## Context

ADR 0003 ordered the helper backends Linux, then Windows, then macOS, and PLANO.md §21 made the
Phase 0 exit criterion wait for P2 (Windows capture). The Linux part of Phase 0 is done (Phase 0
report §1), but P2 needs a Windows machine and had not started. Waiting for it held back Phase 1.

## Decision

Windows is deferred to the end of the plan, after everything else. In Henrique's words, it should
be just another backend (plugin) behind the `MediaBackend` interface.

- Phase 0's exit criterion no longer waits for P2.
- P2 moves to the start of the Windows step of Phase 4, which becomes the last step of that phase.
- The helper order is now **Linux (Wayland)**, then **macOS**, then **Windows** last.

## Consequences

- Phase 0 is closed on the Linux results; Phase 1 no longer deviates from the "no phase starts
  before the previous exit criterion" rule.
- Windows capture (WGC + per-process WASAPI loopback through GStreamer) stays unproven until late,
  so the `MediaBackend` interface must not assume Linux-only behaviour.
- Friends on Windows can watch from the browser but cannot stream until the Windows step ships.
  _Amended by [ADR 0055](0055-browser-go-live-fallback.md) (2026-11-08):_ they can stream from
  the browser as a fallback (up to 1080p60, no per-app audio) until then.
- The reasoning given is the one above; no measurement drove it.
