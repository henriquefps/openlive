# 0067. On the web too, leaving a room keeps the stream; only X stops it

- Status: Proposed
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; replaces "Leaving a stream" in ADR 0059, follows ADR 0061

## Context

In the app, going back keeps the stream in a mini player (ADR 0061). On the web the stream belonged to
the room's page, so the arrow, a link or the browser's back ended it and gave up the slot. The same
button meant two things in two places.

## Decision

**Leaving a room's page keeps the stream and its slot.** It goes on in a mini player on every page
but its room's.

| Action                                                   | Result                                                |
| -------------------------------------------------------- | ----------------------------------------------------- |
| The arrow, the breadcrumb, the sidebar, any link         | Leaves the room; the stream goes on                   |
| The browser's back while watching                        | The page before the room; the stream goes on          |
| Back, or the exit icon, in fullscreen                    | Leaves fullscreen, same room                          |
| X in the mini player, with a slot or a place others want | Asks first: the stream is full, or someone is in line |
| X, otherwise                                             | Stops watching and frees the slot                     |
| Watching another stream                                  | Replaces it                                           |
| Closing or reloading the tab, or signing out             | Ends it                                               |

- **Watching is a state of the room, not a page below it.** Choosing a stream adds no entry to the
  history, and the breadcrumb ends at the room. The address still names the stream, for a reload.
- **One player that moves.** The shell draws the player once and moves its element between the room's
  stage and the mini player. The `<video>`, the pull, the slot, the quality, the volume and the
  viewer brakes stay the same, so nothing reconnects and a browser that asks for a tap before sound
  does not ask again.
- **Where it lives.** On a phone, the app's row at the bottom, with its states and rules. On wider
  screens, a card in the open sidebar, above "Voice connected"; with the sidebar folded, the same
  row at the bottom. It takes its own space, so it covers nothing.
- **With the voice in the same room they are one thing:** one card in the sidebar; one row, with the
  microphone on a phone and all the voice's controls where there is room. Voice in another room
  keeps its own controls.
- "Still watching?", a place in line and the 30 s offer are answered from the mini player. A stream
  that ends there says why in a toast.

## Consequences

- A slot stays taken by someone browsing the app. "Still watching?" bounds it (ADR 0038), and any
  activity on any page counts.
- The browser's back no longer stops a stream. Someone who opened the room's link directly and
  presses back leaves the site, which ends it.
- Leaving a room on a phone with the voice in it leaves only the microphone in the row, as in the
  app: the other voice controls are a tap away, in the room.
- The browser's own picture-in-picture is still a button in the room.

## Evidence

`apps/web/e2e/mini-player.mjs`, with a real stream at 30 fps on a production build: leaving and
returning in every way kept one `<video>`, one subscription and one slot, with 29 to 31 frames
received per second across each page change and at most 183 ms between two frames on screen.
