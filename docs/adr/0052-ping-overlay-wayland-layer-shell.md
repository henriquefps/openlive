# 0052. Pointer pings are drawn by a pure-Go Wayland client on the layer shell, one small surface per ping

- Status: Accepted
- Date: 2026-11-02
- Source: Task P1c (PLANO-CONTROLE-REMOTO.md §0); protocol 1.20, PROTOCOL.md §7.9

## Context

A viewer's pointer ping (protocol 1.20) has to show on the streamer's screen: a pulsing marker
with the viewer's name for about two seconds, at the point of the shared monitor or window. KDE
Plasma (Wayland) comes first. What draws it must:

- stay above every window, fullscreen games included, and take no input: a click or a touch
  goes to what is under the marker, and no keyboard focus moves;
- run the same in the tarball and in the Flatpak, whose runtime (org.freedesktop.Platform 26.08)
  has no Qt and no GTK, and whose sandbox only has the Wayland socket;
- cost nothing while no ping runs: the helper streams games, and an always-mapped transparent
  surface over the whole output keeps the compositor compositing it (and can stop a fullscreen
  game's direct scanout) for the whole stream;
- draw right on fractional scales (1.25, 1.5).

Options considered:

1. **A Qt or GTK window** (or a QML helper process): not in the Flatpak runtime; bundling Qt for a
   marker is tens of MB, and a toplevel window cannot be put above fullscreen windows or made
   input-transparent portably on Wayland.
2. **A KWin script or effect** drawing the marker: KWin scripts have no drawing API for this;
   an effect is C++ built against the KWin version, so it cannot ship with the helper.
3. **A Go Wayland binding** (go-wayland and its forks): generated from the XML, but unmaintained
   for years, and it would add a dependency for about ten requests.
4. **A minimal Wayland client of our own**: the wire format is small (a header and 32-bit
   arguments; descriptors as SCM_RIGHTS), and the overlay needs a fixed list of requests from
   `wl_compositor`, `wl_shm`, `wl_output`, `zwlr_layer_shell_v1` and `wp_viewporter`.

## Decision

1. **Our own minimal Wayland client** (`helper/internal/overlay`), pure Go, no cgo: only the
   requests and events it uses, with their opcodes from the protocol XML. Drawing is software
   into `wl_shm` (a `memfd`), with `golang.org/x/image` (`vector` for the shapes, `opentype` with
   the Go Bold font for the name). No Qt, GTK, cairo or libwayland: the tarball and the Flatpak
   need nothing new.
2. **The wlr layer shell, overlay layer**: above fullscreen windows, `exclusive_zone -1` (placed
   from the output's edges, panels ignored), `keyboard_interactivity none`, and an **empty input
   region** (`wl_surface.set_input_region` with an empty `wl_region`), so pointer and touch go
   through. An integration test checks it without injecting input: a full-output surface with the
   default input region gets `wl_pointer.enter` wherever the pointer is, the same surface with an
   empty region does not.
3. **One small surface per ping, only while it animates.** The surface is the box around the
   marker and its name (about 100 × 88 logical pixels plus the name), anchored top-left with
   margins at the ping. It is created when the ping arrives and destroyed when its two seconds
   end, so nothing is mapped between pings and nothing is drawn: the animation ticks at 60 Hz
   only while a ping runs, and the damage is the ping's own box. This replaces the first idea of
   one transparent surface over the whole output with damage on the ping regions: that one would
   be mapped (and composited) for the whole stream, with a buffer of the output's size (33 MB at
   4K). Concurrent pings are separate surfaces (at most 12; a newer one replaces the oldest).
   The Wayland connection itself stays open while the stream allows pings, mapping nothing.
4. **Scale.** The buffer is the logical box times the output's exact scale (KWin's
   `devicePixelRatio`), shown at the logical size through `wp_viewport.set_destination`. Without
   `wp_viewporter` the scale is rounded up and set with `wl_surface.set_buffer_scale`.
5. **Mapping comes from KWin.** A monitor stream maps the video frame (minus any letterbox) onto
   the output's logical geometry. A window stream maps it onto the window's current geometry
   from the KWin watch script, which now also sends each window's position (client, frame and
   buffer rectangles; the one whose size is the capture's is used), and the marker goes on the
   output that contains the point. A point on no output, on the letterbox, or of a minimized
   window is dropped, as is every ping while the curtain or a pause is on.
6. **`pingOverlay` is announced only when this works**: a Wayland session whose compositor offers
   the layer shell (checked once in the registry) and a capture that can map a ping (KWin is
   watched). X11, GNOME (no layer shell), a capture without KWin and macOS announce false, so the
   room never enables pings there. `doctor` prints the overlay line (layer shell yes or no).

## Consequences

- No new runtime dependency, in the tarball or the Flatpak (`--socket=wayland` was already
  there). One new Go module, `golang.org/x/image` (BSD, like the Go fonts it carries).
- Wayland only. wlroots compositors (Hyprland, Sway) have the layer shell but no KWin to map a
  window, so they announce false until a mapping for them exists. The macOS overlay is a later
  phase.
- The client handles only what it sends: a compositor protocol error ends the connection, which
  the next ping reopens once. Object ids are never reused (a few per ping), well within the
  32-bit space.
- On a monitor stream the marker is captured into the video, so viewers see it twice (accepted
  in PLANO-CONTROLE-REMOTO.md §0). On a window stream it is not.
