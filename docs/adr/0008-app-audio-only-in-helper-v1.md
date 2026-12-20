# 0008. Audio: only the streamed app's audio, in helper v1, off by default

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 8; §8.6

## Context

Streaming a game's or video's sound is useful, but capturing **whole-system audio** would include
the Discord voice call, and viewers would hear their own conversation back.

## Decision

The helper v1 captures audio **per application**: only the process of the streamed window, or,
when streaming a whole screen, the app the person picks. It is **off by default**. Per OS: PipeWire
app nodes on Linux, WASAPI per-process loopback on Windows 10 2004+, ScreenCaptureKit on macOS.
Audio is Opus 48 kHz stereo, 128–160 kbit/s (§8.3).

## Consequences

- Each media backend needs its own per-app audio path.
- The player shows "no audio" when the streamer did not turn audio on, so silence is not mistaken
  for a fault (ADR 0023).

## Evidence

Phase 0 P4 ([report §2](../phase0-report.md#p4-wayland-capture-nvenc-and-per-app-audio)): per-app audio works on Linux with `pw-record`
(`node.autoconnect=false`) linked to the app's output ports with `pw-link`; other apps stay out.
GStreamer's PipeWire audio elements stalled the PipeWire graph (ADR 0029). P7: audio arrives in sync only with a viewer-side change
(ADR 0026).
