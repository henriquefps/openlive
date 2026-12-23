# 0061. In the app, back keeps the stream in a mini player; only X stops it

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's approval of the room redesign on 2026-12-23; refines ADR 0060

## Context

Leaving a room's screen stopped the stream (ADR 0060) while the voice went on, so looking at another
room cost the viewer slot. People press back without thinking.

## Decision

- **Back, and the arrow on the video in portrait, keep the stream and the slot.** It goes on in one
  row docked at the bottom of every screen but its room's. Only X stops it, asking first when others
  want the slot. A place in the queue is kept too, and the 30 s offer and "Still watching?" are
  answered from the row.
- **One row per thing that goes on, each with its room's name:** the stream, and the voice under it
  when it is in another room. In the same room they share the row, with the microphone. A tap goes
  back to the room.
- **One stream at a time.** Watching another replaces it.
- **Nothing left closes the row.** A stream that ends while its room is not on screen says why in a
  toast. Leaving a room whose stream had ended, or was full with no place taken, keeps no row.
- The connection, slot, quality, volume and audio are the app's (`player/host.ts`). Rotation, the
  system bars and full screen stay with the room's screen. The screen stays on while a video is on
  it, in the room or in the row.

## Consequences

- A slot stays taken by someone browsing the app; "Still watching?" bounds it, as in the room.
- Messages count as read only in the room: the row does not show them.
- The web has no mini player, so its arrow still stops the stream (ADR 0059).
