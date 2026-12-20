# 0036. Native mobile app, when needed, in React Native

- Status: Accepted
- Date: 2026-10-27
- Source: Henrique's decision of 2026-10-27; PLANO-VOZ-TEXTO-E-CAMERA.md §10; PLANO.md §21 (Phase 7
  "apps móveis")

## Context

The web app is already an installable PWA and plays streams on phones. A native app only adds what
the browser cannot do: voice with the screen locked or the app in the background (iOS needs native
WebRTC with CallKit, Android a foreground service), picture-in-picture of a WebRTC stream outside
the app on iOS, reliable push notifications, and store presence. Options compared: React Native +
`react-native-webrtc`, Capacitor wrapping the web app, fully native Swift + Kotlin, Flutter +
`flutter_webrtc`.

## Decision

If a native app is built, it is **React Native with `react-native-webrtc`**, with CallKit
(iOS) and ConnectionService / a foreground service (Android) for background voice. It reuses
`@openlive/protocol` (types and validators), the API client, the i18next translations and the
rtc client's state machine; the screens are rebuilt in React Native on the hfps tokens.

Not chosen: Capacitor (fast, but WKWebView WebRTC stops in the background, which is the main
reason to go native), Swift + Kotlin (best quality, two codebases with almost no reuse; reconsider
only if Openlive becomes a product), Flutter (no reuse of the TypeScript code).

## Consequences

- The PWA stays the mobile client until someone needs background voice, PiP or push.
- The native app comes after voice V1 works on the web (PLANO-VOZ-TEXTO-E-CAMERA.md), so it starts from a
  tested protocol and flow.
- Shared code must stay platform-neutral: no DOM or browser-only APIs in `@openlive/protocol` or in
  the rtc client's state machine.
