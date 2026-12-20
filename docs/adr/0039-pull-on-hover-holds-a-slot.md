# 0039. Pull on hover, at the low layer, holding a real viewer slot

- Status: Accepted
- Date: 2026-10-27
- Source: Task D2 (first frame under 1 s); completes ADR 0025; PLANO.md §8.4, §6.4.6, §15

## Context

ADR 0025 connects the viewer's SFU session before the click and left one choice for Phase 2:
pull on the click, pull on hover, or pre-pull the visible streams at the `q` layer and switch up
with `tracks/update`. Pulling on the click measured ~1.0 s (PR #30), right at the 1 s target of
PLANO.md §16, because the pull's two SFU calls (`tracks/new` and the renegotiation) happen after
the click. Pre-pulling costs egress, so PLANO.md §6.4.6 and §15 ask whether it takes viewer slots
and how the meter counts it.

## Decision

- **Pull on hover, desktop only.** When the pointer rests on a stream card for 150 ms, the room
  page takes a viewer slot and pulls the stream's `q` layer (480p30) on the connected session,
  decoding it in a hidden muted `<video>`. On click the watch view takes that source over, shows
  its frames at once and switches to the top layer with `tracks/update` (the SFU asks the helper
  for a keyframe on the new layer; no renegotiation). Pointers without hover (phones, tablets)
  never pre-pull: there is no hover, and their data plans would pay for streams nobody opened.
  Pre-pulling every visible stream was not chosen: it costs egress for every card on screen.
- **A pre-pull holds a real slot.** It counts against the viewer limit like a watch, so the
  worst case of PLANO.md §6.4.6 (slots × bitrate × time) still holds. A full stream is never
  pre-pulled and a hover never joins the queue. One pre-pull per room page at a time.
- **Released quickly.** 5 s after the pointer leaves the card, and 20 s after the hover started
  in any case, the pull is closed and the slot given back.
- **Metered.** The room meter charges the held slot at the `q` layer's rate while it is held,
  and **every join at the top layer's rate**, whatever layer it asks for: the SFU starts every
  new pull on the top layer and steps down to the asked layer over 3–4 s (measured below). This
  also corrects click pulls that ask for a lower layer.
- **On by default**, with `?flags=noprepull` to turn it off in a browser.

## Measurements (local, 2026-10-27)

`apps/web/e2e/prepull-ttff.mjs` through the real Room page: `wrangler dev`, the dev Realtime app,
Vite dev server, `test-stream` 1080p60 f/h/q on NVENC, headless Chrome, a fresh browser context
per run, click and pre-pull interleaved, 20 runs each. TTFF is click → first presented frame.

| Hover before the click | Pull on click: median / p90 / worst | Pull on hover: median / p90 / worst |
| ---------------------- | ----------------------------------- | ----------------------------------- |
| 800 ms                 | 943 / 1,213 / 1,551 ms              | 368 / 459 / 696 ms                  |
| 2 s                    | 961 / 1,319 / 2,945 ms              | 363 / 382 / 488 ms                  |

- The ~350 ms floor of the pre-pull is the page itself (each run is a cold dev page that loads the
  player's lazy chunk); the pull on click pays it too. The difference, ~600 ms, is the SFU calls
  the hover hides. At 800 ms the pull is often not finished when the click comes, and the click
  waits for the rest.
- Egress of a hover without a click: the SFU sent 1080p at ~6.6 Mbit/s in the first second,
  720p at ~5.5 then ~3.6, then 480p30 at ~1 Mbit/s, and nothing ~5 s after the pointer left.
  Measured in the page: **3–6 MB** per abandoned hover (~0.3–1.4 MB during a 2 s hover that ends
  in a click). Twenty abandoned hovers an evening, twenty evenings a month, is ~2 GB of the free
  1,000 GB.

## Consequences

- A hovering viewer shows in the stream's viewer list and slot count for up to 5 s after leaving
  the card (20 s at most). On a full-but-one stream, a hover can make someone else's click see
  "full" for that long.
- The join overhead of ADR 0027 is now charged at the top layer's bitrate for every pull.
- The measurement is local, with the SFU nearby; from the edge the pull costs more (P7b), which
  the hover hides as long as the pointer rests long enough.
