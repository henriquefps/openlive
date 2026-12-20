# 0051. A stopped capture's pipelines are freed: handlers and probes are disconnected, then Go collects

- Status: Accepted
- Date: 2026-10-29
- Source: Task G2 (the Linux helper held 960 MiB of VRAM while idle); fixes the leak noted in
  0050's consequences

## Context

ADR 0050 noted that every capture that stops leaves its GL display and CUDA context behind. On
the development machine (NVIDIA driver 615.78.08, GStreamer 1.28.8) the idle helper held 960 MiB
of VRAM and 45 threads after a few streams in the morning, VRAM taken from the games being
streamed. After about 38 preset changes in one process a new pipeline did not start.

Measured with the test pattern in a test process (1080p60, three NVENC layers, GL path): each
start and stop added **3 threads, 24 open files and 238 MiB of VRAM**, and a forced Go collection
after each stop changed nothing. 960 MiB is four stopped captures.

The cause is in how go-gst (v0.0.2) keeps callbacks. A signal handler (`ConnectNewSample` on each
appsink) or a pad probe (`AddProbe`) stores its Go function in a global registry, and removes it
only when GStreamer drops the closure: when the handler is disconnected, the probe removed, or the
object finalized. Our functions hold the stream (`s`), the stream holds the Go wrappers of its
pipelines and elements, and every wrapper holds a GStreamer reference that only its finalizer
drops. So: registry → function → stream → wrapper → pipeline → appsink → closure. The Go collector
sees the registry as a root and GStreamer sees the references, so no pipeline was ever freed.
Each kept its elements, and the elements keep the GstContexts the pipeline shared: the GL display
and the CUDA context, with their threads (`cuda-EvtHandlr`) and the memory NVENC and CUDA
allocated for them. Setting a pipeline to NULL stops its streaming threads and the encoder
session, but not that.

## Decision

1. **Disconnect what holds the stream.** `gstStream` records how to undo every handler and probe
   whose function holds the stream (`detach`): the appsinks' `new-sample` handlers, the test
   pattern's clock probe (`addProbe`). `Stop` runs them (`release`) after the drain and after the
   pipelines are NULL, so no callback can run any more. A capture branch removes its two probes
   (frames, caps) when it is replaced or stopped, after its pipeline is NULL. A start that fails
   after connecting releases them too. Probes whose functions hold nothing (the latency fix) need
   nothing: they go with their pad.
2. **Collect soon after a stop.** With the cycle broken, the wrappers are freed by their
   finalizers, which run only after a collection. An idle helper allocates next to nothing, so that
   could take until Go's forced collection, two minutes later. `Stop` asks for one a second later
   (`collectSoon`), after the caller has dropped the stream and its bus watches have ended. A stop
   never postpones a collection another one asked for, and one that comes while a collection is
   due gets one more after it.

The drain before NULL (0050) stays as it is: it is about the encoder session, not the contexts.

Measured after the fix, same test process: VRAM goes back to **0 MiB** about a second after every
stop, open files stay at 38, and threads grow by at most 9 over 50 stops (see below), against
150 before. The ADR 0050 reproduction
(`MALLOC_MMAP_THRESHOLD_=65536`, 12 preset switches with live bitrate changes and forced IDRs)
still passes, now with the old contexts really destroyed.

## Considered

- **One GL display and one CUDA context for the process**, handed to every pipeline through
  GstContext. Each cycle would stop growing by a context, but the pipelines and their elements
  would still never be freed (the cycle is in the bindings, not in GStreamer), and an idle helper
  would keep a context and its VRAM for good. Freeing everything is both simpler and better.
- **Unreferencing the wrappers by hand in `Stop`.** Every element of a pipeline holds the shared
  contexts (a bin passes `have-context` on to all its children), so every wrapper ever taken, also
  the short-lived ones from `GetByName` and `GetStaticPad`, would need it, and a call that raced
  with `Stop` (`SetBitrate`, `Snapshot`) would use a freed object. The collector already does it
  safely.
- **Weak references in the callbacks**, so they do not hold the stream. go-gst would still keep the
  functions, and the stream would need another owner to stay alive. Disconnecting is the documented
  way to end a handler.

## Consequences

- A stopped capture gives back its VRAM, threads and files about a second after `Stop`. During
  rapid preset changes (seconds apart in practice) at most one or two stopped captures wait for
  that collection.
- Idle floor: 0 MiB of VRAM. A few threads stay, reused and bounded: the ones the Go runtime keeps
  after cgo calls, GStreamer's idle task-pool threads, and the CUDA driver's one per-process
  thread. Over 50 stops they grew by 0 to 9 in different runs, and no `cuda-EvtHandlr` stayed.
- New callbacks that hold a stream must be registered with `addProbe` or added to `detach`;
  `TestStopFreesTheStream` fails (the stopped stream stays reachable) when one is not.
- Tests: `TestStopFreesTheStream` (x264, no GPU) checks that a stopped test stream is collected;
  `TestLinuxStartStopCycles` (integration, NVENC) stops 50 captures, half ended and half switched,
  and checks threads, files and this process's VRAM.
