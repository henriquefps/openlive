# 0050. Encoders are drained before their pipeline stops, and "run" restarts itself after a crash

- Status: Accepted
- Date: 2026-10-29
- Source: Task H1 (two helper crashes on a live preset change); refines 0030 (encoder rules)

## Context

On the development machine (NVIDIA driver 615.78.08, GStreamer 1.28.8) the helper died twice
with SIGSEGV right after a live preset change: 12 s after a change to 1440p60, and 1 s after one
from 1440p60 to 1080p60 with AV1 off. Both cores have the same stack, in a thread the driver
created (`libnvcuvid.so.1` +0x1b021, +0x1b142, +0x9e19e, +0x9e90d), and the same picture:

- The faulting instruction reads `0xfc468(%rsi)`, an offset into a ~1 MB object that is no
  longer mapped: a large malloc chunk that was freed (glibc unmaps those), so a use-after-free.
- The crashing thread and its sibling (a `pthread_cond_timedwait` in libnvcuvid) belong to the
  **old** pipeline's encoder: their thread name is inherited from the `queueN:src` streaming
  thread of one of its layers. That pipeline's streaming threads are gone, while the new
  pipeline's three NVENC encoders run normally.

A preset change builds a new capture and stops the old one (`liveSession.switchTo`,
`gatedStream.Swap`). Stopping set the pipeline straight to NULL. That is a flush: nvh264enc
destroys its NVENC session with frames still in flight, and the driver's completion thread for
that session wakes up later and reads the freed session.

Reproduced with the test pattern (`TestLinuxPresetSwitches`): switching every 2–3 s between
1080p60, 1440p60 and 1080p120 crashed with the production stack at the third switch in every
run (3 of 3), but only with live bitrate changes or forced IDRs on the encoders (what the rate
controller and PLIs cause all the time in a real stream; 40 switches without them did not crash)
and with `MALLOC_MMAP_THRESHOLD_=65536`. The fixed threshold makes glibc unmap every freed large
chunk, so the stale read faults at once instead of when the memory happens to be returned.

## Decision

1. **Drain before NULL.** `gstStream.Stop` sends EOS into every encoder's sink pad, all at once,
   and waits at most 2 s for each to handle it, then sets the pipeline to NULL and waits for the
   state change. A video encoder handles EOS by finishing every frame it holds (nvh264enc waits
   for NVENC's pending outputs), so the session has nothing in flight when it is destroyed.
   While stopping, the appsinks drop frames and return OK instead of FLUSHING, so the drain can
   finish even when nobody reads the frames any more. An encoder that does not drain in time is
   logged and stopped anyway (no worse than before). This applies to every encoder: VA-API and
   x264 drain cheaply too.
   With the drain, the same reproduction ran 30 and then 37 switches with no crash.
2. **Serialized.** `switchTo` runs under `s.switching`, and `Swap` returns only after the old
   capture's `Stop` (now including the drain) returns, so a teardown never overlaps the next
   rebuild (`TestGatedStreamSwapWaitsForTheOldCapture`). The new capture starts before the old
   one stops, as before, so viewers keep watching. Its frames wait in the stream's buffer for
   the few tens of milliseconds the drain takes.
3. **Restart after a crash.** On Linux `run` is started from a `.desktop` entry (the menu, XDG
   autostart, the Flatpak, the tarball), which has no `Restart=`, so `run` supervises itself. It
   starts a copy of itself (`OPENLIVE_HELPER_SUPERVISED=1`) and starts it again after a crash:
   a fatal signal, or a Go panic (exit 2) after 10 s of uptime. The delays are 1, 2, 5, 10 and
   30 s, and it gives up after 5 restarts within 10 minutes. A clean exit, an error exit, Ctrl+C
   and logout (SIGINT, SIGTERM, SIGHUP, which it forwards to the child) end it. On macOS the
   LaunchAgent's `KeepAlive` (`SuccessfulExit` false) already does this; launchd throttles it.

## Considered

- **Change the preset in place.** The bitrate already changes in place (0030). A new size or
  frame rate renegotiates caps, and nvh264enc 1.28 handles new caps by draining and resetting,
  which destroys and reopens the session anyway. The capture also changes with the preset. It
  would not remove the teardown.
- **One CUDA context for the whole process.** In both cores the old pipeline's CUDA contexts
  were still alive (their `cuda-EvtHandlr` threads run), so the freed object is the encoder
  session, not the context. Sharing a context would not help.
- **The encoder in a child process.** A driver crash would then end one capture, not the helper.
  The drain removes the crash we know of, and the supervisor covers the rest, so it is not
  needed now. It stays the option if driver crashes come back: the capture and encoder pipelines
  move to a child that sends encoded frames over a socket, as the macOS sidecar does.

## Consequences

- A preset change and the end of a stream take a little longer: one drain, a few frames.
- A crash ends the stream, but the helper comes back to the tray and the hub within seconds. A
  crash loop stops after 5 restarts, with an error in the log.
- Found while reproducing, not fixed here: every capture that stops leaves its GL display and
  CUDA context behind (about 3 threads), on main as well. After about 38 preset changes in one
  process, a new pipeline fails to start ("pipeline did not start"). Fixed by ADR 0051: the
  stream's signal handlers and pad probes kept every stopped pipeline alive (238 MiB of VRAM
  each); they are now disconnected at `Stop`, and the pipelines are freed a second later.
