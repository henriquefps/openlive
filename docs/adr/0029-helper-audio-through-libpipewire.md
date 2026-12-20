# 0029. Linux helper captures app audio through libpipewire, not GStreamer's PipeWire elements

- Status: Accepted
- Date: 2026-10-27
- Source: Phase 0 report §3 change 6 (affects PLANO.md §9.2 and §9.3)

## Context

PLANO.md §9.3 plans GStreamer in-process (go-gst) for the Linux backend and PipeWire app nodes for
per-app audio (ADR 0008).

## Decision

The helper captures app audio on Linux **through libpipewire directly** (an unconnected capture
stream linked to the app's output ports), and **never** through GStreamer's PipeWire audio
elements. Video capture keeps using GStreamer.

## Consequences

- The helper needs its own libpipewire binding for audio alongside go-gst.
- A failure in the audio path must not be able to stall screen capture, for this helper or for the
  rest of the desktop.

## Evidence

Phase 0 P4 ([report §2](../phase0-report.md#p4-wayland-capture-nvenc-and-per-app-audio)): GStreamer's PipeWire audio elements (with a null sink)
**stalled the whole PipeWire graph twice**, including KWin screencasts. Per-app audio worked with
`pw-record` (`node.autoconnect=false`) linked to the app's ports with `pw-link`.
