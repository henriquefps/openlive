# 0022. Notifications are optional in-app sounds with a toast; no push

- Status: Accepted, amended by [0063](0063-android-push-through-each-instances-firebase.md) (push in the Android app)
  and [0066](0066-web-push-with-the-instances-own-keys.md) (push in the web app)
- Date: 2026-10-25
- Source: PLANO.md §26 decision 22; §10 "Avisos sonoros"

## Context

People need to know when someone starts streaming, when a queued slot opens, when someone starts
watching their stream, and when their own stream drops.

## Decision

Notices are **sounds inside the app**, each optional and switchable, plus a "mute all", and
**always paired with a visual toast** for people with sound off. No push and no system
notifications in v1. Defaults: stream started in your room (on), queued slot opened (on, you have
30 s), someone started watching you (off), your stream dropped or the network is unstable (on).
Sounds play only with the tab open (background included) and after the person has interacted with
the page (autoplay policy). The helper uses the same sounds for its own notices. The Discord
webhook stays a separate option, off by default.

## Consequences

- Notices reach the web through the `UserHubDO` and are turned into sound and toast there.
- The plan does not say why push was ruled out for v1.
