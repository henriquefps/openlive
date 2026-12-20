<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/readme-header-dark.png">
  <img src="docs/img/readme-header-light.png" alt="Openlive: self-hosted screen sharing">
</picture>

# Openlive

Openlive is a private alternative to Discord for groups of friends: rooms with screen streams,
voice, text and cameras, on a server you own. Each group runs its own instance on its own
Cloudflare account, so the rooms, the members, the messages and the bandwidth bill are theirs.

Someone in a room clicks **Go live** and streams straight from a desktop Chromium-based browser
(Chrome, Edge, …) in good quality, or, for excellent quality, through a small helper on their
computer that captures and encodes the screen with the app's sound. Cloudflare Realtime carries
it, and everyone else in the room watches in the browser about a tenth of a second behind, with
nothing to install. The same room can have a
voice channel with cameras and a text chat.

## Why Openlive

- **Privacy.** Accounts, rooms, chat and usage live in your group's own Cloudflare account.
  Nothing is recorded, there are no ads and nothing scans your content.
- **Ownership and control.** Sign-up is by invite, and the group sets its own roles, room rules
  and bans. No platform decides what your group can do or whether it exists. The code is
  [AGPL-3.0](docs/adr/0006-license-agpl-3.0.md) and you host it yourself.
- **Quality without a subscription.** Streams up to 4K60 (1080p120 and 1440p120 if the admin
  allows), about 100 ms behind the streamer's screen, for everyone in the group. Discord's
  public Go Live tiers list HD streaming as a [Nitro](https://discord.com/nitro) perk.

|                               | Openlive                                                           | Discord                                   |
| ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------- |
| Screen streams                | Up to 4K60, 120 fps up to 1440p (opt-in), ~100 ms, no subscription | HD streaming is a Nitro perk              |
| Voice                         | Per room: mute, deafen, push-to-talk, per-person volume            | Yes                                       |
| Text                          | Per room: mentions, unread, retention you choose (none to 90 d)    | Yes                                       |
| Cameras                       | In voice, 360p and 180p layers, 6 per room by default              | Yes                                       |
| Who holds the data            | Your group, in your Cloudflare account                             | Discord                                   |
| Who sets the rules            | Your group's admins                                                | Discord's terms, then the server's admins |
| Cost                          | Free within Cloudflare's 1,000 GB a month; brakes at your limit    | Free, with paid Nitro tiers               |
| DMs, bots, push notifications | Not yet                                                            | Yes                                       |

Openlive's numbers are measured on one machine (see [Numbers](#numbers)); there is no measured
side-by-side test against Discord ([ADR 0035](docs/adr/0035-no-discord-side-by-side-comparison.md)).

**Honest limits.**

- "Free" means within Cloudflare's free tier, 1,000 GB of egress a month. Above it Cloudflare
  bills US$ 0.05 per GB, and the app warns and brakes at the monthly limit the admin picks ([ADR 0037](docs/adr/0037-monthly-budget-tiers.md)).
- It depends on Cloudflare as infrastructure. That is a much smaller dependency than a social
  network: the account, the code and the data are yours, and the code is portable.
- Not there yet: direct messages, bots and integrations, push notifications, a native mobile app
  (the installable web app covers phones). Openlive is for private groups, not large public
  communities.

Why this direction: [ADR 0041](docs/adr/0041-private-alternative-to-discord.md).

## Screenshots

All taken from the real app on a local instance with made-up people (`pnpm screenshots`, see
[scripts/screenshots](scripts/screenshots/README.md)). They follow your GitHub theme; voice and
cameras show made-up people (AI-generated pictures in
[scripts/screenshots/assets](scripts/screenshots/assets/README.md)), and the streams are stills sent
by the real helper.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/player-dark.png">
  <img src="docs/img/screens/player-light.png" alt="Watching a movie in a room: the player with its quality menu open, the others' cameras in a strip below">
</picture>

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-dark.png">
        <img src="docs/img/screens/room-light.png" alt="A room as a video call: the live movie and four cameras on the stage, two people in voice only in a strip, the chat on the right">
      </picture>
      <p align="center">Watch together: the stream and the cameras on one stage, the chat beside</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/go-live-dark.png">
        <img src="docs/img/screens/go-live-light.png" alt="The Go live panel listing the helper's screen with a live preview">
      </picture>
      <p align="center">Go live from the web: pick a screen, then quality and sound</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-voice-dark.png">
        <img src="docs/img/screens/room-voice-light.png" alt="A voice channel with six people, five on camera, the one speaking ringed">
      </picture>
      <p align="center">A voice channel: a video call with whoever is speaking ringed</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-chat-dark.png">
        <img src="docs/img/screens/room-chat-light.png" alt="A text channel: the page is the chat">
      </picture>
      <p align="center">A text channel</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/space-rooms-dark.png">
        <img src="docs/img/screens/space-rooms-light.png" alt="A space with its rooms">
      </picture>
      <p align="center">A space and its rooms</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/space-members-dark.png">
        <img src="docs/img/screens/space-members-light.png" alt="The members of a space with their roles">
      </picture>
      <p align="center">Members and roles</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/admin-overview-dark.png">
        <img src="docs/img/screens/admin-overview-light.png" alt="The platform page: the cost protection layers with their state, beside this cycle's bandwidth and cost">
      </picture>
      <p align="center">Platform: every cost protection layer's state, and the cycle's usage</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/admin-settings-dark.png">
        <img src="docs/img/screens/admin-settings-light.png" alt="Platform settings: the list of screens beside the monthly limit cards">
      </picture>
      <p align="center">Platform settings: ceilings, monthly limit, estimate</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/admin-users-dark.png">
        <img src="docs/img/screens/admin-users-light.png" alt="The list of every account on the instance">
      </picture>
      <p align="center">Every account on the instance</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/admin-setup-dark.png">
        <img src="docs/img/screens/admin-setup-light.png" alt="The onboarding wizard checking each secret and service">
      </picture>
      <p align="center">First-run wizard: every secret and service checked</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/download-dark.png">
        <img src="docs/img/screens/download-light.png" alt="The Download page with the Linux, macOS and Android files from the GitHub releases">
      </picture>
      <p align="center">Download the helper and the Android app</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/sign-in-dark.png">
        <img src="docs/img/screens/sign-in-light.png" alt="The home page with Discord and e-mail sign-in">
      </picture>
      <p align="center">Sign in with Discord or an e-mail link</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/tutorial-dark.png">
        <img src="docs/img/screens/tutorial-light.png" alt="A step of the interactive tutorial pointing at the rooms tab">
      </picture>
      <p align="center">A short tutorial on each screen's first visit</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/admin-users-mobile-dark.png">
        <img src="docs/img/screens/admin-users-mobile-light.png" width="50%" alt="The list of accounts as cards on a phone">
      </picture>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-create-sheet-mobile-dark.png">
        <img src="docs/img/screens/room-create-sheet-mobile-light.png" width="45%" alt="Creating a room in a bottom sheet on a phone">
      </picture>
      <p align="center">On a phone: tables as cards, dialogs as bottom sheets</p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-mobile-dark.png">
        <img src="docs/img/screens/room-mobile-light.png" alt="A room on a phone: the stream and the cameras on the stage, your own camera small, the controls at the bottom">
      </picture>
    </td>
    <td width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-chat-sheet-mobile-dark.png">
        <img src="docs/img/screens/room-chat-sheet-mobile-light.png" alt="The chat as a bottom sheet over the room on a phone">
      </picture>
    </td>
    <td width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/player-mobile-dark.png">
        <img src="docs/img/screens/player-mobile-light.png" alt="Watching the movie on a phone, the cameras in a strip below">
      </picture>
    </td>
    <td width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/img/screens/room-voice-mobile-dark.png">
        <img src="docs/img/screens/room-voice-mobile-light.png" alt="A voice channel on a phone, the cameras filling the screen">
      </picture>
    </td>
  </tr>
</table>

## Features

**Watch**

- In any recent browser, on desktop or phone. No install, no account on a third-party service.
- First frame in about 0.4 s: the player connects while you look at the room and starts pulling
  the stream when you point at its card.
- Automatic quality with a manual override (1080p60, 720p60, 480p30), volume and mute per stream,
  theater mode, picture in picture, full screen, and stats for nerds (`I`).
- A full stream has a queue, members first. A tab left in the background or an idle viewer stops
  receiving video but keeps their seat.

**Stream**

- From the browser, with nothing to install: a desktop Chromium-based browser (Chrome, Edge, …)
  shares a screen, window or tab, up to 1080p60 with simulcast, with sound where the browser
  shares it (the whole system's on Windows). Works on Windows today.
- For excellent quality, a native helper captures a screen or a single window with that app's sound: on Linux with Go,
  GStreamer and PipeWire, encoding on the GPU (NVENC, VA-API) or with x264; on macOS with
  ScreenCaptureKit and VideoToolbox.
- Start, pause (privacy curtain), change quality and stop from the web; the helper sits in the
  tray.
- Visual clicks, if the streamer allows them: a viewer clicks the video and a pulsing marker with
  their name shows on the streamer's screen (KDE Plasma for now). Nothing is clicked for real.
- Presets: text and code (1080p30), game (1080p60), max (1440p60) and native (the screen's own
  resolution, up to 4K60), plus Game 120
  (1080p120) and Max 120 (1440p120) when the admin allows 120 fps. Sent as simulcast layers so
  each viewer gets what their connection holds.

**Talk**

- Voice in any room that has it: mute, deafen, push-to-talk, input and output devices, volume per
  person and a speaking ring. Owners and admins can server-mute or remove someone from voice. Up to
  12 people by default.
- Cameras in voice, off by default: two simulcast layers (360p and 180p), 6 per room by default,
  in a call layout that fills the screen (side by side, a grid, you in a corner in a call of two,
  a click to pin someone), with the larger tiles on the better layer. On a bad network the camera steps down before the
  voice does.
- Text chat per room: mentions, edit and delete, unread badges, links, and history kept for none,
  7, 30 or 90 days, as the room chooses.
- Each room picks what it has: streams, voice (with or without cameras), text, or any mix.

**Rooms and access**

- Spaces for each group, fixed rooms, and quick rooms with a short join code that close on
  their own.
- Invite links with roles (owner, admin, member, guest), optional approval and expiry. Guests
  watch only until someone lets them stream. Restricted rooms, bans and an audit log.
- Sign in with Discord or a magic link by e-mail. English and Brazilian Portuguese.

**Costs and brakes**

- A monthly bandwidth limit in plain tiers: Cloudflare's free 1,000 GB, fixed amounts, a custom
  value or unlimited, with the cost of each.
- The usage meter compares Openlive's own estimate with Cloudflare's reported egress, and the
  brakes act on the larger. At the limit new streams are blocked (or only warned, if you choose); near it,
  economy mode caps the quality. Voice keeps working at the limit; new cameras are blocked.
- Ceilings for resolution, frame rate, bitrate, viewers per stream and streams per room, which
  spaces and rooms can only lower.

**Admin**

- A first-run wizard checks every secret and binding, walks through the ceilings and the limit,
  and opens the first space.
- The platform page shows the month's usage, projection and cost per space, how streams played
  (first frame, freezes, dropped streams) and which helpers had trouble, and every cost protection
  layer with its state now (circuit breaker, limits brake, monthly limit, viewer brakes, Workers
  plan), with a screen that explains how they work together.
- Every account with its spaces, sessions and devices: revoke, ban, delete. Spaces can be
  suspended.

## How it works

![The big picture: the helper on the streamer's PC publishes to the Realtime SFU; the Worker, with its Durable Objects, D1, R2 and Analytics Engine, runs the rooms; viewers pull one layer in the browser](docs/architecture/slides-assets/big-picture.png)

One Cloudflare Worker serves the web app, the REST API and the room WebSockets. Each room is a
Durable Object that knows who is here, who is live and who holds a viewer slot; D1 keeps the
accounts, spaces and usage; R2 keeps the stream thumbnails. Media never touches the Worker: the
helper (or the streamer's browser) publishes to the Realtime SFU and viewers subscribe to it.

The whole story, with every number sourced, is in
[docs/architecture/](docs/architecture/README.md): a
[single-page article](docs/architecture/openlive-architecture.html) and a
[slide deck (PDF)](docs/architecture/openlive-architecture.slides.pdf).

The wire protocol is in [docs/PROTOCOL.md](docs/PROTOCOL.md). Why it is all on Cloudflare, what that costs and what keeps it
portable: [docs/why-cloudflare.md](docs/why-cloudflare.md).

## Numbers

| What                   | Measured                                                                      |
| ---------------------- | ----------------------------------------------------------------------------- |
| Glass-to-glass latency | about 100 ms (median 102 ms at 1080p60, 91 ms at 1440p60)                     |
| First frame            | about 0.4 s (median 363 ms, pulling on hover)                                 |
| Quality                | 1080p60 and 1440p60; native up to 4K60; 1080p120 and 1440p120, off by default |
| Free bandwidth         | 1,000 GB a month per instance (Cloudflare Realtime), about 19 full hours      |

Sources: [docs/architecture/evidence.md](docs/architecture/evidence.md).

## Self-host

> [!WARNING]
> **Your instance, your Cloudflare bill.** Openlive is open source and comes with no warranty
> (AGPL-3.0). The brakes and the monthly limit can fail: whoever deploys an instance is fully
> responsible for its usage and for any cost owed to Cloudflare. Watch your usage in the admin
> panel and in Cloudflare's dashboard, and set billing notifications on your Cloudflare account.

Each group deploys to its own Cloudflare account. The quickest way needs only a browser:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/henriquefps/openlive)

It copies the repository into your GitHub account, deploys it on a free `workers.dev` address and
keeps it up to date; the first visit then sets up Realtime, the login challenge and the login
methods ([docs/self-host.md](docs/self-host.md#deploy-to-cloudflare-button)).

For a domain of yours, or with everything kept in Worker secrets, run the setup from a clone,
without editing any file:

```sh
pnpm install
pnpm run setup -- --domain live.example.com --dry-run   # checks and plan; calls nothing
pnpm run setup -- --domain live.example.com             # or: --workers-dev <name>
```

The setup checks the toolchain and the account, helps with the Discord and Resend keys, creates
what is missing, deploys, and prints the install code that makes you the admin. It is safe to run
again. [docs/self-host.md](docs/self-host.md) is the full checklist, with costs and
troubleshooting.

## The helper

Viewers need only the browser, and anyone can go live from a desktop Chromium-based browser
(Chrome, Edge, …) in good quality, up to 1080p60. The helper is for excellent quality: up to 4K60
and 120 fps, GPU encoding, only the chosen app's sound, less CPU. The Go live panel offers it
first and the browser as the alternative. Releases ship a tarball
(`./install.sh` into `~/.local`) and a Flatpak for Linux, and a disk image for macOS; see
[packaging/linux/README.md](packaging/linux/README.md) and
[packaging/macos/README.md](packaging/macos/README.md). The official builds are on
[GitHub Releases](https://github.com/henriquefps/openlive/releases); a self-hosted instance serves
them to its members from `/download` after
`pnpm run helper:publish -- --env production --from-release <version>` (nothing to build or copy:
the page links to the release files on GitHub;
[docs/self-host.md](docs/self-host.md#6-install-the-helper-and-stream)). Then pair it with your
instance and start it from the menu:

```sh
openlive-helper pair --instance https://live.example.com
openlive-helper doctor   # desktop, GPU, encoders and an encode test, for bug reports
```

| System  | Helper                                                                                             |
| ------- | -------------------------------------------------------------------------------------------------- |
| Linux   | ✅ Wayland (KDE tested; GNOME, Hyprland, Sway expected) through the portal and PipeWire            |
| macOS   | ✅ macOS 13 or later, ScreenCaptureKit and VideoToolbox; a signed, notarized disk image            |
| Windows | Last ([ADR 0032](docs/adr/0032-windows-helper-backend-last.md)); stream from the browser meanwhile |

Watching works on every system with a recent browser; streaming from the browser works on every
desktop with a Chromium-based browser ([ADR 0055](docs/adr/0055-browser-go-live-fallback.md)).

## Android app (beta)

An Android app (7 or later) lets you watch, chat and talk from the phone, with voice that keeps
running in the background. It is a beta and is not on the Play Store: download the `.apk` from the
[releases tagged `android-v`](https://github.com/henriquefps/openlive/releases?q=android-v&expanded=true),
open it on the phone, allow installing from that source and choose "Install anyway" if Play Protect
warns, then add your server with an invite link. The release lists the SHA-256 of the file and of
the signing certificate. [Obtainium](https://obtainium.imranr.dev/) keeps it up to date: add
`https://github.com/henriquefps/openlive`, turn on "Include prereleases", and filter APKs by
`android` and release titles by `^Openlive Android`. The same app works with every Openlive
server. Details: [apps/mobile/README.md](apps/mobile/README.md).

## Project layout

```
apps/
  api/          Worker (Hono): REST API, RoomDO, UserHubDO, SpaceDO, D1 migrations, wrangler.jsonc
  web/          React + Vite web app (shadcn/ui), English and Brazilian Portuguese
packages/
  protocol/     JSON Schema of the room protocol, generated TS and Go types
  usage/        The bandwidth and cost model shared by the API and the web
helper/         The native helper (Go): capture, encode, publish, tray
packaging/      Helper packages (Linux tarball and Flatpak)
scripts/        Self-host setup, releases, README screenshots, icon tools, the leak check
docs/           Protocol, self-hosting, observability, architecture, decisions (adr/), plans (planos/)
```

## Development

Node 26 (`.nvmrc`), pnpm 12.15 (`corepack enable`), Go 1.27 and GStreamer for the helper.

```sh
pnpm install
pnpm lint          # ESLint over the whole workspace
pnpm typecheck     # tsc in every package
pnpm test          # Vitest in every package (the Worker tests run in workerd)
pnpm format:check  # Prettier
pnpm i18n:check    # every string in both languages
pnpm leak-check    # no personal data, real instance ids or secrets in tracked files
(cd helper && go test ./... && golangci-lint run)
```

Run it locally: `pnpm --filter @openlive/api dev` (the Worker on :8790) and
`pnpm --filter @openlive/web dev` (Vite on :5179). [apps/web/README.md](apps/web/README.md) covers
the design system and localization, and [helper/README.md](helper/README.md) the local
end-to-end loop with a real stream.

All code, comments, commit messages and docs are in English. The API returns error codes with
parameters (`{ "code": "stream_permission_required" }`), never user-facing text; the web app
translates them.

## Plans and decisions

- [docs/adr/](docs/adr/README.md): the architecture decision records, the record of every
  significant decision.
- [docs/planos/](docs/planos/README.md): the working plans (in Portuguese), starting with
  [PLANO.md](docs/planos/PLANO.md), and [docs/phase0-report.md](docs/phase0-report.md) for the
  results of the Phase 0 proofs.

## Contributing

Bug reports, ideas and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md) covers running
it locally, the conventions and the pull request flow. Commits are signed off under the
[Developer Certificate of Origin](CONTRIBUTING.md#developer-certificate-of-origin) (`git commit -s`).
Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report vulnerabilities privately as
[SECURITY.md](SECURITY.md) explains.

## License

Openlive is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only, [ADR 0006](docs/adr/0006-license-agpl-3.0.md)). You can use, modify and self-host it freely; if you
offer a modified version to others over a network, you must make its source code available to
them under the same license. The bundled third-party packages and their licenses are listed in
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES), and the helper's in the `THIRD_PARTY_NOTICES` shipped
with each release.
