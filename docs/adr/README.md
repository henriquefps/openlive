# Architecture decision records

An architecture decision record (ADR) is a short note that records one significant decision: the
situation that called for it, what was decided, and what follows from it. ADRs are kept so that
later readers (people or agents) can see why the project is the way it is without digging
through the plan or old PRs.

Here, ADRs record the decisions in PLANO.md §26 ("Decisões registradas") in English, plus
decisions that Phase 0 effectively made ([phase0-report.md](../phase0-report.md) §3) and changes
introduced while writing the contracts (for example [PROTOCOL.md](../PROTOCOL.md)). PLANO.md (in
Portuguese) keeps the full reasoning; each ADR points to the section it condenses.

## Rules

- One decision per file, named `NNNN-kebab-title.md`, numbered in order and never reused.
- **Status** is one of:
  - `Proposed`: written down but not yet accepted by Henrique;
  - `Accepted`: in force;
  - `Superseded by NNNN`: replaced by a later ADR, kept for history;
  - `Rejected`: considered and declined.
- An accepted ADR is not rewritten. To change a decision, write a new ADR and mark the old one
  `Superseded by NNNN`. Fixing typos or links is fine.
- Faithful to the source: an ADR condenses the reasoning it cites and does not invent new reasons.
  Where the source gives little reasoning, the ADR says so.
- Add an **Evidence** section when something was measured, citing the Phase 0 report, a test or
  the PR that measured it.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN | Rejected
- Date: YYYY-MM-DD
- Source: where the decision and its reasoning live (PLANO.md section, report, PR)

## Context

The situation and the forces that called for a decision.

## Decision

What was decided, stated plainly.

## Consequences

What follows, good and bad, including open questions.

## Evidence

(Optional) Measurements that support or constrain the decision, with links to the Phase 0 report,
the tests or the PRs that measured them.
```

## Index

Decisions 1–35 of PLANO.md §26 map one-to-one to ADRs 0001–0035. Decisions 1–23 were made in an
interview on 2026-10-25; decision 24 on 2026-10-26 (PLANO.md §15). ADRs 0025–0031 came from Phase 0
and the protocol work and were accepted by Henrique on 2026-10-27, together with his decisions
0032–0035. PLANO.md §26 decision 36 groups smaller Phase 0 adjustments with no ADR of their own
(Phase 0 report §3 changes 4 and 7–10). Decision 37, the contribution policy (2026-10-28), is ADR 0042.

| ADR                                                          | Title                                                                                    | Status             | Date       | Source                                     |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------ | ---------- | ------------------------------------------ |
| [0001](0001-self-host-first.md)                              | Self-host first                                                                          | Accepted           | 2026-10-25 | §26 decision 1                             |
| [0002](0002-admin-configurable-quality-ceiling.md)           | Quality ceiling configured by the admin at onboarding                                    | Accepted           | 2026-10-25 | §26 decision 2                             |
| [0003](0003-os-order-linux-windows-macos.md)                 | Helper platform order: Linux (Wayland), then Windows, then macOS                         | Superseded by 0032 | 2026-10-25 | §26 decision 3                             |
| [0004](0004-own-login-discord-and-email.md)                  | Own login with Discord OAuth and e-mail magic link; no Cloudflare Access                 | Accepted           | 2026-10-25 | §26 decision 4                             |
| [0005](0005-block-new-streams-at-quota-end.md)               | Block new streams when the monthly quota runs out                                        | Accepted           | 2026-10-25 | §26 decision 5                             |
| [0006](0006-license-agpl-3.0.md)                             | License: AGPL-3.0                                                                        | Accepted           | 2026-10-25 | §26 decision 6                             |
| [0007](0007-end-to-end-encryption-later-optional.md)         | End-to-end encryption: a later, optional per-room feature                                | Accepted           | 2026-10-25 | §26 decision 7                             |
| [0008](0008-app-audio-only-in-helper-v1.md)                  | Audio: only the streamed app's audio, in helper v1, off by default                       | Accepted           | 2026-10-25 | §26 decision 8                             |
| [0009](0009-full-stream-queue-members-first.md)              | Full stream: a queue, with members ahead of guests                                       | Accepted           | 2026-10-25 | §26 decision 9                             |
| [0010](0010-product-name-openlive.md)                        | Product name: Openlive                                                                   | Accepted           | 2026-10-25 | §26 decision 10                            |
| [0011](0011-new-repository-private-until-phase-0-ends.md)    | New repository, private until the end of Phase 0, then public                            | Superseded by 0057 | 2026-10-25 | §26 decision 11                            |
| [0012](0012-guests-watch-only-until-granted.md)              | Guests only watch until someone grants them streaming                                    | Accepted           | 2026-10-25 | §26 decision 12                            |
| [0013](0013-viewer-limit-platform-ceiling.md)                | Viewer limit: a platform ceiling that lower levels can only reduce                       | Accepted           | 2026-10-25 | §26 decision 13                            |
| [0014](0014-visual-identity-hfps.md)                         | Visual identity: hfps                                                                    | Accepted           | 2026-10-25 | §26 decision 14                            |
| [0015](0015-code-language-english.md)                        | Everything in the repository is in English                                               | Accepted           | 2026-10-25 | §26 decision 15                            |
| [0016](0016-ui-language-english-default-pt-br.md)            | UI in English by default, pt-BR optional; the server returns codes                       | Accepted           | 2026-10-25 | §26 decision 16                            |
| [0017](0017-thumbnail-visibility.md)                         | Thumbnails: visible to whoever may watch; source-picker thumbnails never stored          | Accepted           | 2026-10-25 | §26 decision 17                            |
| [0018](0018-helper-multiple-instances-one-stream.md)         | Helper pairs with several instances but streams to one at a time                         | Accepted           | 2026-10-25 | §26 decision 18                            |
| [0019](0019-wayland-portal-confirmed-by-hand.md)             | Wayland tests: the portal dialog is confirmed by hand during development                 | Accepted           | 2026-10-25 | §26 decision 19                            |
| [0020](0020-streamer-upload-guidance.md)                     | Streamer upload: per-preset requirement, upload test, recommended preset and warning     | Accepted           | 2026-10-25 | §26 decision 20                            |
| [0021](0021-backup-out-of-scope.md)                          | Backup is out of scope; only D1 Time Travel                                              | Accepted           | 2026-10-25 | §26 decision 21                            |
| [0022](0022-in-app-sounds-no-push.md)                        | Notifications are optional in-app sounds with a toast; no push                           | Accepted           | 2026-10-25 | §26 decision 22                            |
| [0023](0023-player-volume-and-mute.md)                       | Player volume and mute, remembered per streamer; one audible stream in multi-view        | Accepted           | 2026-10-25 | §26 decision 23                            |
| [0024](0024-keep-card-with-in-app-cost-warnings.md)          | Keep the card on the Cloudflare account; in-app cost warnings are mandatory              | Accepted           | 2026-10-26 | §26 decision 24                            |
| [0025](0025-viewer-connects-before-click.md)                 | The viewer connects to the SFU before the click                                          | Accepted           | 2026-10-27 | §26 decision 25                            |
| [0026](0026-lip-sync-one-msid-stream.md)                     | Lip sync in the viewer: audio and video in one msid stream                               | Accepted           | 2026-10-27 | §26 decision 26                            |
| [0027](0027-cost-model-billed-egress-overheads.md)           | Cost model: ~1.5× the layer bitrate plus ~15 MB per viewer join                          | Accepted           | 2026-10-27 | §26 decision 27                            |
| [0028](0028-client-side-simulcast-policy.md)                 | Simulcast: client-side layer selection, starting on the high layer                       | Accepted           | 2026-10-27 | §26 decision 28                            |
| [0029](0029-helper-audio-through-libpipewire.md)             | Linux helper captures app audio through libpipewire, not GStreamer's PipeWire elements   | Accepted           | 2026-10-27 | §26 decision 29                            |
| [0030](0030-keyframe-on-every-pli.md)                        | Every PLI/FIR forces an IDR; fixed VBV; longer GOP                                       | Accepted           | 2026-10-27 | §26 decision 30                            |
| [0031](0031-viewer-slots-as-websocket-leases.md)             | Viewer slots are WebSocket leases (`slot.*`) instead of `watch`/`unwatch`                | Accepted           | 2026-10-27 | §26 decision 31                            |
| [0032](0032-windows-helper-backend-last.md)                  | Windows helper backend comes last                                                        | Accepted           | 2026-10-27 | §26 decision 32                            |
| [0033](0033-domain-of-the-maintainers-instance.md)           | Domain of the maintainer's instance: a subdomain of the maintainer's own domain          | Accepted           | 2026-10-27 | §26 decision 33                            |
| [0034](0034-magic-link-email-through-resend.md)              | Magic-link e-mail goes through Resend by default                                         | Accepted           | 2026-10-27 | §26 decision 34                            |
| [0035](0035-no-discord-side-by-side-comparison.md)           | No side-by-side comparison with Discord in Phase 0                                       | Accepted           | 2026-10-27 | §26 decision 35                            |
| [0036](0036-native-mobile-app-react-native.md)               | Native mobile app, when needed, in React Native                                          | Accepted           | 2026-10-27 | PLANO-VOZ-TEXTO-E-CAMERA §10               |
| [0037](0037-monthly-budget-tiers.md)                         | Monthly usage budget tiers (free, 1,500, 2,000, 5,000 GB, custom, unlimited)             | Accepted           | 2026-10-27 | Task B1; refines 0005, 0024                |
| [0038](0038-viewer-brakes-keep-the-slot.md)                  | Viewer brakes: a hidden tab keeps its slot, an idle viewer releases it                   | Accepted           | 2026-10-27 | Task D1; refines 0031                      |
| [0039](0039-pull-on-hover-holds-a-slot.md)                   | Pull on hover at the low layer, holding a real viewer slot                               | Accepted           | 2026-10-27 | Task D2; completes 0025                    |
| [0040](0040-120-fps-presets.md)                              | 120 fps presets: top layer only, off by default, the SDP announces the real level        | Accepted           | 2026-10-27 | Task H1; PLANO-120FPS F1–F2                |
| [0041](0041-private-alternative-to-discord.md)               | Openlive is a private alternative to Discord for groups                                  | Accepted           | 2026-10-28 | Task P1; builds on 0001, 0037              |
| [0042](0042-contributions-under-the-dco.md)                  | Contributions under the DCO, not a CLA                                                   | Accepted           | 2026-10-28 | Task G3; completes 0006                    |
| [0043](0043-av1-second-track.md)                             | AV1 as a second track with the top layer only, off by default                            | Accepted           | 2026-10-28 | Task A2; builds on 0028, 0030              |
| [0044](0044-do-writes-in-free-tier.md)                       | DO writes within the free tier: leases and meter in memory, one room tick                | Accepted           | 2026-10-28 | Task W1; refines 0005, 0031                |
| [0045](0045-voice-sink-out-of-app-audio.md)                  | Voice plays into a helper voice sink that app-audio capture leaves out                   | Accepted           | 2026-10-28 | Task A3; refines 0008, 0029                |
| [0046](0046-av1-modes.md)                                    | AV1 modes per preset: save data or quality                                               | Accepted           | 2026-10-28 | Task A4; refines 0043                      |
| [0047](0047-workers-logs-in-free-tier.md)                    | Workers Logs within the free tier: sampled invocations, no per-message lines             | Accepted           | 2026-10-28 | Task O1; extends 0044                      |
| [0048](0048-macos-app-developer-id-dmg.md)                   | The macOS helper ships as a notarized Developer ID app in a disk image                   | Accepted           | 2026-10-28 | Task M3; follows M1, M2, #66               |
| [0049](0049-mobile-app-login-pkce.md)                        | The mobile app signs in through the system browser with PKCE, to an app token            | Accepted           | 2026-10-28 | Task A0; builds on 0036                    |
| [0050](0050-drain-encoders-before-teardown.md)               | Encoders are drained before their pipeline stops; "run" restarts itself after a crash    | Accepted           | 2026-10-29 | Task H1; refines 0030                      |
| [0051](0051-free-stopped-pipelines.md)                       | A stopped capture's pipelines are freed: handlers and probes disconnected, Go collects   | Accepted           | 2026-10-29 | Task G2; fixes 0050's leak                 |
| [0052](0052-ping-overlay-wayland-layer-shell.md)             | Pointer pings: a pure-Go Wayland client on the layer shell, one surface per ping         | Accepted           | 2026-11-02 | Task P1c; protocol 1.20                    |
| [0053](0053-durable-object-circuit-breaker.md)               | A circuit breaker in every Durable Object stops one that goes wild                       | Accepted           | 2026-11-07 | Incident 2026-11-07; 0044                  |
| [0054](0054-limits-monitor-and-brake.md)                     | Limits monitor and brake: alerts and an account-wide stop below 100 %                    | Accepted           | 2026-11-07 | Incident 2026-11-07; refines 0044          |
| [0055](0055-browser-go-live-fallback.md)                     | Streaming from the browser is a limited fallback; the helper stays recommended           | Accepted           | 2026-11-08 | Henrique 2026-11-08; amends 0032           |
| [0056](0056-instance-live-stream-cap.md)                     | Optional cap on live streams across the instance, counted from stream_starts             | Accepted           | 2026-12-03 | Task C4; builds on 0037, 0054              |
| [0057](0057-develop-in-the-public-repository.md)             | Develop in the public repository: one repository, leak check in CI and before every push | Accepted           | 2026-12-19 | Henrique 2026-12-19; supersedes 0011       |
| [0058](0058-deploy-to-cloudflare-button.md)                  | Deploy to Cloudflare button: root config, provider credentials sealed in D1, env wins    | Accepted           | 2026-12-19 | Task: Deploy button; PLANO-OSS §2.2        |
| [0059](0059-room-on-a-phone-and-leaving-a-stream.md)         | The web room on a phone: one column, and what back, the arrow and X do                   | Accepted           | 2026-12-23 | Henrique 2026-12-23; refines 0009, 0038    |
| [0060](0060-app-room-one-column-and-leaving-a-stream.md)     | The app's room: one column, what leaves a stream, what counts as activity                | Accepted           | 2026-12-23 | Room redesign; refines 0038                |
| [0061](0061-back-keeps-the-stream-in-a-mini-player.md)       | In the app, back keeps the stream in a mini player; only X stops it                      | Accepted           | 2026-12-23 | Room redesign; refines 0060                |
| [0062](0062-picture-in-picture-and-background-clock.md)      | Picture-in-picture on Android, and time that passes with the app away                    | Accepted           | 2026-12-23 | PR #3; refines 0038                        |
| [0063](0063-android-push-through-each-instances-firebase.md) | Android push through each instance's own Firebase project                                | Accepted           | 2026-12-23 | Henrique 2026-12-23; amends 0022           |
| [0064](0064-an-instance-has-its-own-name-and-icon.md)        | An instance has its own name and icon                                                    | Accepted           | 2026-12-23 | Henrique 2026-12-23; builds on 0049        |
| [0065](0065-the-instances-name-at-sign-in.md)                | The web's sign-in says which server it is                                                | Accepted           | 2026-12-23 | Henrique 2026-12-23; refines 0064          |
| [0066](0066-web-push-with-the-instances-own-keys.md)         | Web Push for the web app, with the instance's own keys                                   | Accepted           | 2026-12-23 | Henrique 2026-12-23; extends 0063          |
| ADR                                                          | Title                                                                                    | Status             | Date       | Source                                     |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------ | ---------- | ------------------------------------------ |
| [0001](0001-self-host-first.md)                              | Self-host first                                                                          | Accepted           | 2026-10-25 | §26 decision 1                             |
| [0002](0002-admin-configurable-quality-ceiling.md)           | Quality ceiling configured by the admin at onboarding                                    | Accepted           | 2026-10-25 | §26 decision 2                             |
| [0003](0003-os-order-linux-windows-macos.md)                 | Helper platform order: Linux (Wayland), then Windows, then macOS                         | Superseded by 0032 | 2026-10-25 | §26 decision 3                             |
| [0004](0004-own-login-discord-and-email.md)                  | Own login with Discord OAuth and e-mail magic link; no Cloudflare Access                 | Accepted           | 2026-10-25 | §26 decision 4                             |
| [0005](0005-block-new-streams-at-quota-end.md)               | Block new streams when the monthly quota runs out                                        | Accepted           | 2026-10-25 | §26 decision 5                             |
| [0006](0006-license-agpl-3.0.md)                             | License: AGPL-3.0                                                                        | Accepted           | 2026-10-25 | §26 decision 6                             |
| [0007](0007-end-to-end-encryption-later-optional.md)         | End-to-end encryption: a later, optional per-room feature                                | Accepted           | 2026-10-25 | §26 decision 7                             |
| [0008](0008-app-audio-only-in-helper-v1.md)                  | Audio: only the streamed app's audio, in helper v1, off by default                       | Accepted           | 2026-10-25 | §26 decision 8                             |
| [0009](0009-full-stream-queue-members-first.md)              | Full stream: a queue, with members ahead of guests                                       | Accepted           | 2026-10-25 | §26 decision 9                             |
| [0010](0010-product-name-openlive.md)                        | Product name: Openlive                                                                   | Accepted           | 2026-10-25 | §26 decision 10                            |
| [0011](0011-new-repository-private-until-phase-0-ends.md)    | New repository, private until the end of Phase 0, then public                            | Superseded by 0057 | 2026-10-25 | §26 decision 11                            |
| [0012](0012-guests-watch-only-until-granted.md)              | Guests only watch until someone grants them streaming                                    | Accepted           | 2026-10-25 | §26 decision 12                            |
| [0013](0013-viewer-limit-platform-ceiling.md)                | Viewer limit: a platform ceiling that lower levels can only reduce                       | Accepted           | 2026-10-25 | §26 decision 13                            |
| [0014](0014-visual-identity-hfps.md)                         | Visual identity: hfps                                                                    | Accepted           | 2026-10-25 | §26 decision 14                            |
| [0015](0015-code-language-english.md)                        | Everything in the repository is in English                                               | Accepted           | 2026-10-25 | §26 decision 15                            |
| [0016](0016-ui-language-english-default-pt-br.md)            | UI in English by default, pt-BR optional; the server returns codes                       | Accepted           | 2026-10-25 | §26 decision 16                            |
| [0017](0017-thumbnail-visibility.md)                         | Thumbnails: visible to whoever may watch; source-picker thumbnails never stored          | Accepted           | 2026-10-25 | §26 decision 17                            |
| [0018](0018-helper-multiple-instances-one-stream.md)         | Helper pairs with several instances but streams to one at a time                         | Accepted           | 2026-10-25 | §26 decision 18                            |
| [0019](0019-wayland-portal-confirmed-by-hand.md)             | Wayland tests: the portal dialog is confirmed by hand during development                 | Accepted           | 2026-10-25 | §26 decision 19                            |
| [0020](0020-streamer-upload-guidance.md)                     | Streamer upload: per-preset requirement, upload test, recommended preset and warning     | Accepted           | 2026-10-25 | §26 decision 20                            |
| [0021](0021-backup-out-of-scope.md)                          | Backup is out of scope; only D1 Time Travel                                              | Accepted           | 2026-10-25 | §26 decision 21                            |
| [0022](0022-in-app-sounds-no-push.md)                        | Notifications are optional in-app sounds with a toast; no push                           | Accepted           | 2026-10-25 | §26 decision 22                            |
| [0023](0023-player-volume-and-mute.md)                       | Player volume and mute, remembered per streamer; one audible stream in multi-view        | Accepted           | 2026-10-25 | §26 decision 23                            |
| [0024](0024-keep-card-with-in-app-cost-warnings.md)          | Keep the card on the Cloudflare account; in-app cost warnings are mandatory              | Accepted           | 2026-10-26 | §26 decision 24                            |
| [0025](0025-viewer-connects-before-click.md)                 | The viewer connects to the SFU before the click                                          | Accepted           | 2026-10-27 | §26 decision 25                            |
| [0026](0026-lip-sync-one-msid-stream.md)                     | Lip sync in the viewer: audio and video in one msid stream                               | Accepted           | 2026-10-27 | §26 decision 26                            |
| [0027](0027-cost-model-billed-egress-overheads.md)           | Cost model: ~1.5× the layer bitrate plus ~15 MB per viewer join                          | Accepted           | 2026-10-27 | §26 decision 27                            |
| [0028](0028-client-side-simulcast-policy.md)                 | Simulcast: client-side layer selection, starting on the high layer                       | Accepted           | 2026-10-27 | §26 decision 28                            |
| [0029](0029-helper-audio-through-libpipewire.md)             | Linux helper captures app audio through libpipewire, not GStreamer's PipeWire elements   | Accepted           | 2026-10-27 | §26 decision 29                            |
| [0030](0030-keyframe-on-every-pli.md)                        | Every PLI/FIR forces an IDR; fixed VBV; longer GOP                                       | Accepted           | 2026-10-27 | §26 decision 30                            |
| [0031](0031-viewer-slots-as-websocket-leases.md)             | Viewer slots are WebSocket leases (`slot.*`) instead of `watch`/`unwatch`                | Accepted           | 2026-10-27 | §26 decision 31                            |
| [0032](0032-windows-helper-backend-last.md)                  | Windows helper backend comes last                                                        | Accepted           | 2026-10-27 | §26 decision 32                            |
| [0033](0033-domain-of-the-maintainers-instance.md)           | Domain of the maintainer's instance: a subdomain of the maintainer's own domain          | Accepted           | 2026-10-27 | §26 decision 33                            |
| [0034](0034-magic-link-email-through-resend.md)              | Magic-link e-mail goes through Resend by default                                         | Accepted           | 2026-10-27 | §26 decision 34                            |
| [0035](0035-no-discord-side-by-side-comparison.md)           | No side-by-side comparison with Discord in Phase 0                                       | Accepted           | 2026-10-27 | §26 decision 35                            |
| [0036](0036-native-mobile-app-react-native.md)               | Native mobile app, when needed, in React Native                                          | Accepted           | 2026-10-27 | PLANO-VOZ-TEXTO-E-CAMERA §10               |
| [0037](0037-monthly-budget-tiers.md)                         | Monthly usage budget tiers (free, 1,500, 2,000, 5,000 GB, custom, unlimited)             | Accepted           | 2026-10-27 | Task B1; refines 0005, 0024                |
| [0038](0038-viewer-brakes-keep-the-slot.md)                  | Viewer brakes: a hidden tab keeps its slot, an idle viewer releases it                   | Accepted           | 2026-10-27 | Task D1; refines 0031                      |
| [0039](0039-pull-on-hover-holds-a-slot.md)                   | Pull on hover at the low layer, holding a real viewer slot                               | Accepted           | 2026-10-27 | Task D2; completes 0025                    |
| [0040](0040-120-fps-presets.md)                              | 120 fps presets: top layer only, off by default, the SDP announces the real level        | Accepted           | 2026-10-27 | Task H1; PLANO-120FPS F1–F2                |
| [0041](0041-private-alternative-to-discord.md)               | Openlive is a private alternative to Discord for groups                                  | Accepted           | 2026-10-28 | Task P1; builds on 0001, 0037              |
| [0042](0042-contributions-under-the-dco.md)                  | Contributions under the DCO, not a CLA                                                   | Accepted           | 2026-10-28 | Task G3; completes 0006                    |
| [0043](0043-av1-second-track.md)                             | AV1 as a second track with the top layer only, off by default                            | Accepted           | 2026-10-28 | Task A2; builds on 0028, 0030              |
| [0044](0044-do-writes-in-free-tier.md)                       | DO writes within the free tier: leases and meter in memory, one room tick                | Accepted           | 2026-10-28 | Task W1; refines 0005, 0031                |
| [0045](0045-voice-sink-out-of-app-audio.md)                  | Voice plays into a helper voice sink that app-audio capture leaves out                   | Accepted           | 2026-10-28 | Task A3; refines 0008, 0029                |
| [0046](0046-av1-modes.md)                                    | AV1 modes per preset: save data or quality                                               | Accepted           | 2026-10-28 | Task A4; refines 0043                      |
| [0047](0047-workers-logs-in-free-tier.md)                    | Workers Logs within the free tier: sampled invocations, no per-message lines             | Accepted           | 2026-10-28 | Task O1; extends 0044                      |
| [0048](0048-macos-app-developer-id-dmg.md)                   | The macOS helper ships as a notarized Developer ID app in a disk image                   | Accepted           | 2026-10-28 | Task M3; follows M1, M2, #66               |
| [0049](0049-mobile-app-login-pkce.md)                        | The mobile app signs in through the system browser with PKCE, to an app token            | Accepted           | 2026-10-28 | Task A0; builds on 0036                    |
| [0050](0050-drain-encoders-before-teardown.md)               | Encoders are drained before their pipeline stops; "run" restarts itself after a crash    | Accepted           | 2026-10-29 | Task H1; refines 0030                      |
| [0051](0051-free-stopped-pipelines.md)                       | A stopped capture's pipelines are freed: handlers and probes disconnected, Go collects   | Accepted           | 2026-10-29 | Task G2; fixes 0050's leak                 |
| [0052](0052-ping-overlay-wayland-layer-shell.md)             | Pointer pings: a pure-Go Wayland client on the layer shell, one surface per ping         | Accepted           | 2026-11-02 | Task P1c; protocol 1.20                    |
| [0053](0053-durable-object-circuit-breaker.md)               | A circuit breaker in every Durable Object stops one that goes wild                       | Accepted           | 2026-11-07 | Incident 2026-11-07; 0044                  |
| [0054](0054-limits-monitor-and-brake.md)                     | Limits monitor and brake: alerts and an account-wide stop below 100 %                    | Accepted           | 2026-11-07 | Incident 2026-11-07; refines 0044          |
| [0055](0055-browser-go-live-fallback.md)                     | Streaming from the browser is a limited fallback; the helper stays recommended           | Accepted           | 2026-11-08 | Henrique 2026-11-08; amends 0032           |
| [0056](0056-instance-live-stream-cap.md)                     | Optional cap on live streams across the instance, counted from stream_starts             | Accepted           | 2026-12-03 | Task C4; builds on 0037, 0054              |
| [0057](0057-develop-in-the-public-repository.md)             | Develop in the public repository: one repository, leak check in CI and before every push | Accepted           | 2026-12-19 | Henrique 2026-12-19; supersedes 0011       |
| [0058](0058-deploy-to-cloudflare-button.md)                  | Deploy to Cloudflare button: root config, provider credentials sealed in D1, env wins    | Accepted           | 2026-12-19 | Task: Deploy button; PLANO-OSS §2.2        |
| [0059](0059-room-on-a-phone-and-leaving-a-stream.md)         | The web room on a phone: one column, and what back, the arrow and X do                   | Accepted           | 2026-12-23 | Henrique 2026-12-23; refines 0009, 0038    |
| [0060](0060-app-room-one-column-and-leaving-a-stream.md)     | The app's room: one column, what leaves a stream, what counts as activity                | Accepted           | 2026-12-23 | Room redesign; refines 0038                |
| [0061](0061-back-keeps-the-stream-in-a-mini-player.md)       | In the app, back keeps the stream in a mini player; only X stops it                      | Accepted           | 2026-12-23 | Room redesign; refines 0060                |
| [0062](0062-picture-in-picture-and-background-clock.md)      | Picture-in-picture on Android, and time that passes with the app away                    | Accepted           | 2026-12-23 | PR #3; refines 0038                        |
| [0063](0063-android-push-through-each-instances-firebase.md) | Android push through each instance's own Firebase project                                | Accepted           | 2026-12-23 | Henrique 2026-12-23; amends 0022           |
| [0064](0064-an-instance-has-its-own-name-and-icon.md)        | An instance has its own name and icon                                                    | Accepted           | 2026-12-23 | Henrique 2026-12-23; builds on 0049        |
| [0065](0065-the-instances-name-at-sign-in.md)                | The web's sign-in says which server it is                                                | Accepted           | 2026-12-23 | Henrique 2026-12-23; refines 0064          |
| [0067](0067-the-web-keeps-the-stream-in-a-mini-player.md)    | On the web too, leaving a room keeps the stream; only X stops it                         | Proposed           | 2026-12-23 | Henrique 2026-12-23; replaces part of 0059 |
