# 0003. Helper platform order: Linux (Wayland), then Windows, then macOS

- Status: Superseded by [0032](0032-windows-helper-backend-last.md)
- Date: 2026-10-25
- Source: PLANO.md §26 decision 3; §9.3

## Context

The helper needs a native capture, encode and per-app audio backend for each OS, behind one
`MediaBackend` interface. They cannot all be built at once.

## Decision

Build the backends in this order: **Linux (Wayland)** first, tested on the maintainer's Linux machine, then
**Windows**, then **macOS** (last, but included). Linux uses the xdg-desktop-portal ScreenCast +
PipeWire with GStreamer in-process (go-gst); Windows uses Windows Graphics Capture and WASAPI
per-process loopback through GStreamer; macOS uses a Swift sidecar with ScreenCaptureKit.

## Consequences

- Wayland portal behaviour varies by compositor, so the test machine's GPU, driver, compositor and
  PipeWire version are recorded, and a second compositor is tested before v1.
- Windows and macOS capture stay unproven until Phase 0 proofs P2 and P3 run.
- The plan states the order but gives little reason for it beyond the available test machine.

## Evidence

Phase 0 P4 ([report §2](../phase0-report.md#p4-wayland-capture-nvenc-and-per-app-audio)) proved the Linux path on an Arch-based distribution with KDE Plasma 6.8 and NVENC.
P2 (Windows) and P3 (macOS) have not started (report §4, risk 9).
