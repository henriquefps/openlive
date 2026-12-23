# 0062. Picture-in-picture on Android, and time that passes with the app away

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's approval of the room redesign on 2026-12-23; the spike in PR #3; amends
  PLANO-APP-MOBILE.md §1, refines ADR 0038

## Context

Leaving the app while watching should keep the picture in Android's window. There, and with the app
away in general, React Native pauses: its screen stops updating and its timers stop, because they run
on the display's frame callback. So the rules "the media stops after 10 s, the slot goes back after a
minute" never ran on a phone, nor did the slot's renewal, the sockets' pings or the reconnection of a
voice call. Even `fetch` resolves through a timer. And since Android 15 an app that left the screen
loses its network after about 10 s; in battery saver it loses it at once.

## Decision

- **React Native stays paused in the window.** Telling it that the app is active would have reached
  everyone who follows the app's state (read messages, camera, push to talk). A native view
  (`OpenlivePipModule`) shows the video, or a word when there is none, and Android's buttons: sound,
  your microphone, and a check mark during "Still watching?". There is no microphone in push to talk,
  because the window only knows taps. The app's own videos under it stop being drawn.
- **It opens by itself while a stream plays,** from the room or the mini player, not over a sheet or
  a dialog, with a switch in the settings. It takes the stream's shape. Its X stops watching and frees
  the slot; it closes itself when watching ends. Your camera is off in it, as whenever the app is not
  in front.
- **Android 12 or later.** Older versions open the window another way, which we could not test; the
  background rules below apply to them.
- **A native clock** (`src/background/`, `OpenliveClockModule`) runs the app's `setTimeout` and
  `setInterval` while the app is away and something needs time to pass: a stream or a voice call. With
  neither, nothing runs. It replaces the globals, so that libraries and `fetch` are covered.
  Measuring who speaks keeps React Native's own timers: nobody sees it.
- **A system job for the minute after leaving** (`LeavingJobService`) keeps the network until the
  slot is back, and ends with it. The window's X starts it for 5 s. It asks for a network: in battery
  saver Android gives it only to jobs that do.

## Consequences

- Leaving without the window: the video stops at 10 s and the slot is free at 60 s, also with the
  screen off.
- The clock replaces a global. A library that keeps its own reference to a timer from before
  `src/background` loads is not covered, so it is the first import of the app.
- The expedited job has a daily quota; past it a plain job runs, which Android may start late. The
  slot then goes back when its lease expires (90 s).

## Evidence

- Phone (Android 17, battery saver on, 1080p30): 10 minutes in the window with voice, median
  29.9 fps, no freeze, 2 frames dropped of 18,178, slot kept. After leaving without the window: video
  stopped at 10 s, slot back at 60 s, with and without voice.
- Emulator (Android 16): the same rules with the screen off. "Still watching?" without an answer
  closes the window and frees the slot. The window recovers from a lost network.
