# 0059. The web room on a phone: one column, and what back, the arrow and X do

- Status: Accepted; "Leaving a stream" is replaced by [0067](0067-the-web-keeps-the-stream-in-a-mini-player.md)
- Date: 2026-12-23
- Source: Henrique's approval of the room redesign on 2026-12-23; refines ADR 0009, 0038

## Context

On a phone the web room put 182 px of headers before any content, showed a live stream as one more
camera tile, and opened the chat over the video. A phone turned sideways is about 800 px wide, so
the 768 px breakpoint took it for a tablet. Four controls left a stream (the breadcrumb, "Close",
"Back to the room", the browser's back) and none said which of them also left the room.

The approved design is shared with the Android app. There, going back keeps the stream in a mini
player. The web has no mini player: leaving the room's page ends its connection.

## Decision

**The layout.** On a phone the room is the whole screen, in one order in every state: the stage, the
people, the chat, the voice. The app's top bar and sidebar are hidden inside a room.

- A phone is a screen narrower than 768 px, or a touch screen at most 500 px tall. From 560 px wide,
  such a short screen is sideways, and so is a phone in fullscreen: the video fills it and the chat
  opens beside it.
- When space is short the chat's title goes first, then the strip of cameras becomes a row of photos,
  and with the keyboard open the video shrinks to 120 px. The limits are in rem, so larger letters
  count.
- The visible height above the keyboard comes from `visualViewport`, because the iPhone does not
  shrink the page.
- Fullscreen on a phone is the page, not the player alone, so the chat, the sheets and the voice
  controls come along.

**Leaving a stream.**

| Action                                  | Result on the web                                     |
| --------------------------------------- | ----------------------------------------------------- |
| Back, or the exit icon, in fullscreen   | Leaves fullscreen, same room                          |
| The browser's back while watching       | Stops watching, stays in the room                     |
| The arrow on the video                  | Leaves the room for its space, which stops the stream |
| X on the video                          | Stops watching and frees the slot, stays in the room  |
| X or the arrow, with a slot others want | Asks first: the stream is full, or someone is in line |
| "Close" on a stream that ended          | Back to the room's stage                              |

While a slot is offered there is no X: "Not now" is the answer.

## Consequences

- The web and the app look the same and differ in one thing: on the web the arrow stops the stream.
  A mini player for the web, with the player above the routes as the voice already is, is the
  follow-up that would remove the difference.
- The browser's back cannot ask before it gives up a slot; the arrow and X can.
- "Still watching?" shows inside the player on a phone, so the chat stays in use. What counts as an
  answer does not change (ADR 0038): any touch or key on the page.
- On the desktop the live streams take the stage with the people in a row under them, and the
  devices and "You're on camera" are in the "Voice connected" panel. The rest is as before.
