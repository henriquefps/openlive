# 0060. The app's room: one column, what leaves a stream, and what counts as activity

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's approval of the room redesign on 2026-12-23; refines ADR 0009, 0023, 0038

## Context

In the Android app the player replaced the room: watching hid the chat, the people and your own
microphone, and the room itself hid the chat behind a tab. The back button, the player's own back
and the stream ending all closed the player without a word, and closing it on a full stream sent
the viewer to the end of the queue. "Still watching?" (ADR 0038) counted touches on the player,
which was the whole screen.

## Decision

**One order in every state:** the stage on top, the people in voice in a strip, the chat, the voice
bar at the bottom. Nothing hides behind a tab. When the messages have no room, what gives way is, in
order, the chat's title, the strip (a row of photos), the preview of a stream not watched yet and,
with the keyboard open, the video, down to 120 px (`apps/mobile/src/lib/room-layout.ts`).

**Leaving a stream:**

| Action                                          | Result                                                |
| ----------------------------------------------- | ----------------------------------------------------- |
| Back in landscape, or the exit full screen icon | Portrait, same room                                   |
| Back, or the arrow on the video, in portrait    | The previous screen                                   |
| X on the video                                  | Stops watching and frees the slot, stays in the room  |
| X with a slot (or a place in line) others want  | Asks first: the stream is full, or someone waits      |
| Another live stream                             | Switches; to a full one it asks, then joins its queue |
| The stream ends                                 | Says why, until "Close"                               |

During a queue offer there is no X: "Not now" is the answer. Back answers "Still watching?" with
yes, as before.

**The watch belongs to the app, not to a screen** (`apps/mobile/src/player/host.ts`, as the voice in
`voice/host.ts`): connection, slot, queue, quality, volume (per streamer, ADR 0023) and audio focus.
Rotation, the system bars and full screen belong to the room's screen. Leaving the room stops the
stream today, in one effect of `RoomScreen.tsx`; the mini player replaces that effect.

**Activity for brake 6** is any touch or typing in the room, not only on the video: someone who
chats under the video is there. It restarts the count; it does not answer an open question.

## Consequences

- A stream and every camera of the voice are decoded at the same time, which the old player avoided.
  The cameras of the strip stay on the low layer; only one shown large asks for the high one.
- Messages under the video are visible, so they count as read while watching. A folded chat and a
  closed one in landscape do not.
- Someone who only touches the voice bar for hours keeps their slot.
