# Self-hosting Openlive

Each group runs Openlive in **its own Cloudflare account**. Every instance gets its own free
Realtime quota (1,000 GB of egress a month), and nobody else pays for your bandwidth. This guide is
a checklist: do the boxes in order and you end with a running instance, your admin account and a
first invite (PLANO.md §17.1, PLANO-OPEN-SOURCE.md §2).

One Worker serves everything: the web app as static assets, the REST API under `/api/*` and the
room WebSocket under `/ws/*`, with D1 for data, Durable Objects for rooms, a private R2 bucket for
thumbnails and the helper downloads, Analytics Engine for metrics, and Cloudflare Realtime (SFU and TURN) for media.

There are two ways to deploy:

- **[The Deploy to Cloudflare button](#deploy-to-cloudflare-button)**: a browser and a GitHub
  account, nothing to install. The instance gets a free `workers.dev` address, and updates itself
  once you add one file to your copy.
- **The setup** (`pnpm run setup`, sections 1 to 4): from a clone on your computer. It also
  attaches a domain of yours, keeps every key in Worker secrets, and publishes the helper.

## Deploy to Cloudflare button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/henriquefps/openlive)

You need a Cloudflare account with **R2 enabled** (it asks for a card once, see
[Before you start](#1-before-you-start)) and a GitHub account
([ADR 0058](adr/0058-deploy-to-cloudflare-button.md)).

1. **Make three secrets**, each a long random string (a password manager can make them, or
   `openssl rand -hex 32`): `SESSION_SECRET` (signs the logins), `INSTALL_CODE` (makes you the
   admin; anyone who has it before you use it could claim the instance, so make it long: the first
   run refuses one shorter than 20 characters) and
   `CREDENTIALS_KEY` (encrypts the keys the onboarding stores; keep a copy).
2. **Press the button.** Cloudflare connects to GitHub and asks for a repository name, the Worker
   name (the address becomes `<worker>.<your-subdomain>.workers.dev`), names for the D1 database
   and the R2 bucket, and the three secrets. Keep the build command `pnpm run build` and the deploy
   command `pnpm run deploy`.
3. **What it creates:** a copy of this repository in your GitHub account, the Worker with Workers
   Builds connected to the copy, the D1 database (the deploy command applies the migrations), the
   R2 bucket and the Durable Objects. The Analytics Engine dataset appears on the first write. It
   **cannot** create the Realtime SFU app, the TURN key, the Turnstile widget or a custom domain:
   the first run below creates the first three.
4. **First run.** Open the address. Nothing can sign in yet, so the home page asks for the install
   code, your e-mail and your name: that creates your account as the platform admin and opens the
   setup wizard. The e-mail is your account's address: once e-mail login works, the sign-in link
   goes there. If it answers that the install code is too short, open the Worker in the dashboard
   → _Settings → Variables and Secrets_, set `INSTALL_CODE` to a random string of 20 characters or
   more (`openssl rand -hex 32`), deploy it, and enter the new code.
5. **Cloudflare and login methods** (the wizard's second step). Paste:
   - **A Cloudflare API token** that creates what the button could not. Dashboard → _My Profile →
     API Tokens → Create Token → Custom token_, permissions **Account → Cloudflare Realtime →
     Edit** and **Account → Turnstile → Edit**, account resources: only this account. The Worker
     creates the Realtime SFU app, the TURN key and a managed Turnstile widget for its own
     address, each named `Openlive <address>`. The token is used for that request only and not
     kept: delete it afterwards. If it reaches several accounts, also enter the account ID.
   - **An analytics token** (optional, recommended): a second custom token with **Account →
     Account Analytics → Read** (and **Account → Billing → Read** on Workers Paid). It is kept: the
     usage meter and the [limits brake](#the-limits-brake-in-detail) read Cloudflare's figures
     with it.
   - **At least one login method** before your first session ends (30 days): a Resend key with a
     sender on a domain verified in Resend, and/or a Discord application, whose redirect the card
     shows (see step 4 of [Run the setup](#4-run-the-setup) for both).

   Each key is stored in D1, encrypted with AES-GCM under a key derived from `CREDENTIALS_KEY`,
   and never shown again. A Worker secret of the same name (dashboard → the Worker → _Settings →
   Variables and Secrets_) always wins over the stored value. The address the wizard ran on
   becomes the instance's `APP_ORIGIN`, which the Turnstile widget and the Discord redirect are
   tied to.

6. **The rest of the wizard** is the same as for any instance: [step 5](#5-first-login-install-code-onboarding-first-invite)
   below, and [Costs](#7-costs-in-plain-words) for what it can cost.

**Updates.** The button copies the repository without its `.github/workflows/` folder, so add the
update workflow once: on GitHub, open your copy → _Add file → Create new file_, name it
`.github/workflows/sync-upstream.yml`, paste the contents of
[this repository's file](https://github.com/henriquefps/openlive/blob/main/.github/workflows/sync-upstream.yml)
and commit it to `main`. Once a day, and when you run it
(GitHub → your copy → _Actions → Sync with upstream Openlive → Run workflow_), it merges this
repository's `main` into your copy and pushes, and Workers Builds deploys it, migrations first. It
keeps your Worker and resource names in `wrangler.jsonc`. It never changes `.github/workflows/`
(a workflow's token may not), so a change there reaches you only if you merge by hand. If a change
of your own conflicts with upstream, it stops without pushing and GitHub e-mails you about the
failed run. If Actions are off in the copy, turn them on; GitHub also pauses the schedule of a
public repository after 60 days without activity (re-enable it in the same screen).

**Not yet from the browser:** publishing a helper version for `/download`
([step 6](#6-install-the-helper-and-stream)) needs a clone and the setup's files; a custom domain
needs the setup too (or a route you add yourself, plus `APP_ORIGIN` as a Worker variable).

**One instance per account.** The Analytics Engine dataset is named `openlive_metrics` in every
instance, and datasets are shared by name across an account: a second Openlive in the same account
writes into the first one's metrics and status page. Deploy it in an account of its own.

**If the first build fails** with Analytics Engine error 10089, the account has not used Analytics
Engine yet: open _Workers & Pages → Analytics Engine_ in the dashboard once, then retry the build.

**Rotate or remove.** Secrets live in the Worker's _Settings → Variables and Secrets_. Changing
`CREDENTIALS_KEY` makes the stored keys unreadable: the wizard's card says so, and you paste them
again. To remove the instance, delete the Worker, the D1 database and the R2 bucket in the
dashboard, the Realtime app and TURN key (_Realtime_), the Turnstile widget (_Turnstile_), and the
copy on GitHub.

## Deploy with the setup

You never edit a file of the repository. Everything that makes the instance yours lives in
git-ignored files under `apps/api/`, written by the setup:

| File                             | What                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------- |
| `.instance.<env>.json`           | Worker name, address, e-mail sender, resource names and ids. No secrets.         |
| `.secrets.<env>` (mode 0600)     | The secrets, uploaded with every deploy.                                         |
| `wrangler.<env>.generated.jsonc` | The committed template (`env.production` in `wrangler.jsonc`) with the above in. |

`<env>` is a local name for the instance, `production` by default (`--env`). One clone can deploy
several instances, each with its own `--env`.

---

## 1. Before you start

- [ ] **A Cloudflare account** (<https://dash.cloudflare.com/sign-up>). The free plan is enough for
      Workers, Durable Objects, D1 and Analytics Engine.
- [ ] **Card or not.** Decide now, because R2 asks:
  - **R2 needs an R2 subscription.** It costs $0 within its free tier, but enabling it asks for
    a payment method. Without R2 there is no instance today.
  - **Realtime** has no plan and is **never blocked** by Cloudflare: above the free 1,000 GB a
    month it bills $0.05/GB to the card on file. Openlive keeps the card on purpose and brakes in
    the app instead: you pick a monthly limit, it warns at 70 %, 90 % and 100 %, and by default
    blocks new streams at 100 % (see [Costs](#7-costs-in-plain-words) below).
- [ ] **An address**, one of:
  - **A domain of yours** whose zone is in the same Cloudflare account and **active** (dashboard
    → your domain → Overview says _Active_). Any subdomain works, e.g. `live.example.com`.
  - **A free workers.dev address**, `<name>.<your-subdomain>.workers.dev`. Open _Workers & Pages_
    in the dashboard once so the account gets its subdomain. No domain needed; e-mail login then
    needs a domain verified in Resend anyway (below), so Discord is the easy login here.
- [ ] **At least one login method** (both is best). You create the keys during the setup, which
      prints the exact values to paste, but have the accounts ready:
  - **Discord:** a Discord account, for an application at
    <https://discord.com/developers/applications>.
  - **E-mail (magic link):** a [Resend](https://resend.com) account and a domain you can add DNS
    records to. Resend only sends to people other than you from a **verified domain** ([ADR 0034](adr/0034-magic-link-email-through-resend.md)).
- [ ] **Node 26 and pnpm 12.15**: install Node from <https://nodejs.org>, then `corepack enable`.
- [ ] **This repository**, and its dependencies:

  ```sh
  git clone https://github.com/henriquefps/openlive.git && cd openlive
  pnpm install
  ```

## 2. Log in to Cloudflare (twice)

The setup drives two pinned CLIs: wrangler for D1, R2 and the deploy, and `cf` for the Realtime
app, the TURN key and the Turnstile widget, which wrangler's login cannot create.

```sh
pnpm --filter @openlive/api exec wrangler login
pnpm --filter @openlive/setup exec cf auth login
```

- [ ] Both open the browser; accept with the account that will run the instance.

## 3. Check, then look at the plan

```sh
pnpm run setup -- --domain live.example.com --check     # or: --workers-dev openlive
```

> It is `pnpm run setup`, with `run`. A bare `pnpm setup` is pnpm's own command (it configures
> pnpm's home directory) and never reaches Openlive's setup.

`--check` runs the checks below and stops. They only read; nothing is created:

```text
Checks:
  [ok] Node.js: 26.12.1
  [ok] pnpm: 12.15.0
  [ok] Dependencies: installed
  [ok] wrangler login: 1 account(s)
  [ok] cf login (Realtime): logged in
  [ok] R2 enabled: enabled
  [ok] Zone for live.example.com: example.com is active
```

Each failed check (`[XX]`) prints a `fix:` line with what to do: install Node, `corepack enable`,
`pnpm install`, one of the two logins, enable R2 (dashboard → R2 Object Storage, card asked
once), add the domain to the account or finish its nameserver change, or pick the workers.dev
subdomain. With several accounts on one login, add `--account-id <id>` (the setup lists them).

Then the plan. `--dry-run` calls nothing and writes nothing:

```sh
pnpm run setup -- --domain live.example.com --dry-run
```

```text
Plan:
   1. [>] Check the login: wrangler whoami (and cf auth whoami for Realtime)
   2. [=] Address https://live.example.com (custom domain)
   3. [~] Write apps/api/.instance.production.json
   4. [~] Create apps/api/.secrets.production from .secrets.example (mode 0600)
   5. [?] Set up login (Discord, e-mail or both)
   6. [*] D1 database openlive
   ...
  [+] create  [*] create if missing  [=] keep  [~] write locally  [>] run  [?] question
```

- [ ] No `Errors` section in the plan.

Options worth knowing: `--name <worker>` (Worker name with `--domain`; default `openlive`, or
`openlive-<env>` for another `--env`), `--email-from "Openlive <login@example.com>"` (default with
`--domain`: `login@` that domain), `--env <name>` for a second instance, `--no-metrics` to deploy
without the Analytics Engine binding, `--log-sampling <0..1>` for the share of invocations Workers
Logs keeps (default 0.1, see [Workers Logs](#workers-logs) below), `--yes` to skip the
confirmations (and the questions: then the keys must already be in the secrets file).

## 4. Run the setup

```sh
pnpm run setup -- --domain live.example.com
```

It asks before each step that creates something or deploys. What each step does and prints:

1. **Checks** as above. Then **the plan**, with the account.
2. **Address.** Taken from `--domain` / `--workers-dev`. Without them it asks: _1. a domain of
   yours, 2. a workers.dev address_. It is stored in `.instance.<env>.json`, so later runs never
   ask again.
3. **Login** (the secrets assistant), when the secrets file has no login method yet:
   _1. Discord 2. E-mail 3. Both_.
   - **Discord.** It prints the exact redirect to add, for your address:

     ```text
     2. OAuth2 → Redirects → add exactly:
          https://live.example.com/api/auth/discord/callback
     ```

     Create the application, add that redirect, **Save Changes**, then paste the Client ID and
     the Client Secret (_Reset Secret_ shows it once). The setup checks the pair with Discord
     (a client-credentials request; nobody signs in) and asks again if Discord refuses it.

     <!-- screenshot: discord-oauth-redirects -->

   - **E-mail.** In Resend: _API Keys → Create API Key_ with **Sending access**, and _Domains →
     Add Domain_ with the sender's domain (the setup names it). Add the DNS records Resend shows
     in the Cloudflare dashboard of that zone and wait for **Verified**. Paste the key: the setup
     checks it without sending anything (a send-only key answers `restricted_api_key` to a
     read, which proves it is real; a full-access key also lets it check that the sender's
     domain is verified).

     <!-- screenshot: resend-api-key-sending-access -->
     <!-- screenshot: resend-domain-verified -->

   - **Analytics token (optional).** Real Realtime egress in the in-app meter instead of the
     estimate. Dashboard → _My Profile → API Tokens → Create Token → Custom token_, permission
     **Account → Account Analytics → Read**, this account only. The setup verifies the token and
     reads one row of usage with it. Enter skips it. On Workers Paid also add **Account → Billing →
     Read**: with it the instance finds out by itself that the account is on Workers Paid and on
     which day its billing cycle renews (see [The brakes](#the-brakes-what-each-one-does)).

     <!-- screenshot: cloudflare-analytics-token -->

   Pasted values are never shown, not even as dots, and go straight into
   `apps/api/.secrets.<env>` (mode 0600). Prefer editing that file? Fill in `DISCORD_CLIENT_ID`
   and `DISCORD_CLIENT_SECRET` and/or `RESEND_API_KEY` (and optionally `CLOUDFLARE_API_TOKEN`)
   and run again; the assistant only asks for what is missing.

4. **D1 database** and **`wrangler.<env>.generated.jsonc`** (the template with your account and
   database ids).
5. **R2 bucket** (private: no public URL).
6. **Realtime SFU app and TURN key.** Cloudflare shows their tokens only once, so they go straight
   into the secrets file and are never printed.
7. **Turnstile widget** (with a domain of yours). An anti-bot challenge on the e-mail login form,
   so bots cannot spend your Resend quota or mail strangers. The setup finds the widget an earlier
   run made for your domain (`Openlive <domain>`, managed mode) or creates one, and stores
   `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. It needs the **Turnstile Sites Write**
   permission on `cf`'s login: without it the setup says so and goes on, and the login works
   without the challenge. To add it later, run
   `pnpm --filter @openlive/setup exec cf auth login --force` and the setup again. On a
   workers.dev address there is no widget. Turn it off by emptying both lines in the secrets file.
8. **`SESSION_SECRET`, `INSTALL_CODE`** generated, **`CLOUDFLARE_ACCOUNT_ID`** stored.
9. **Key check.** The login keys and the analytics token are checked again; a refused key stops
   here, before anything is deployed.
10. **Build** the web app, **apply the D1 migrations** remotely.
11. **Deploy** with `wrangler deploy --secrets-file`: code and secrets go up as **one version**,
    so no version without secrets ever takes traffic. With a custom domain the same deploy
    attaches the domain and its DNS record and certificate.

It ends with:

```text
Openlive is deployed: https://live.example.com
Sign in at https://live.example.com

Install code (shown once; sign in and enter it to become the admin): 7K2Q-M9XD-4RTB
Claim it now: until then, anyone who finds the address can sign up.
```

- [ ] You have the install code. Lost it? It is `INSTALL_CODE` in `apps/api/.secrets.<env>`.

**If a step fails**, the setup lists what that run already did and stops. Nothing is lost:
run the same command again. It finds what exists (from the account and from
`.instance.<env>.json`), creates only what is missing, and never creates a second database,
bucket, Realtime app or TURN key. Never add `DEV_AUTH` to the secrets file: the setup refuses to
deploy it.

## 5. First login, install code, onboarding, first invite

- [ ] Open the address. A brand-new custom domain can take a few minutes to resolve (see
      [Troubleshooting](#9-troubleshooting)).
- [ ] **Sign in** with Discord or the e-mail link.
- [ ] **Claim the instance**: _Claim it with the install code_ (`/admin/claim`), enter the code.
      The first account to do so becomes the platform admin (PLANO.md §15.1).
      **Do this right after the first deploy.** Until the instance is claimed, sign-up is open:
      anyone who finds the address can create an account (so that you can create yours). They
      cannot become admin without the install code, and once you claim the instance it is
      invite-only, but accounts made before that stay; check `/admin/users` after claiming.
- [ ] **Onboarding** (`/admin/setup`): the checks of the instance (each with ✅ or what is
      missing), the cost calculator, the monthly limit, and your first **space**.

  <!-- screenshot: admin-onboarding-checks -->

- [ ] **Invite people.** New instances are **invite-only**: create an invite link or a quick room
      code in the space and send it. Accounts that exist always sign in. "Who can join" is in
      `/admin/settings/access`; `/admin/users` lists every account and can sign one out, ban it from the
      instance or delete it with its personal data.

## 6. Install the helper and stream

Viewers need only the browser. Anyone can also go live from a desktop Chromium-based browser
(Chrome, Edge, …) with nothing to install, up to 1080p60: in a room, **Go live**, then **Stream
from the browser**. For excellent quality (up to 4K60 and 120 fps, GPU encoding, only the app's
sound), whoever streams installs the **helper** (Linux and macOS today; Windows later):

- [ ] **Choose the helper version your instance offers** (once per helper version), so members
      can download it from `/download`. From the repository, logged in to wrangler as in step 2:

      ```sh
      pnpm run helper:publish -- --env production --from-release 0.2.0 --dry-run   # the plan only
      pnpm run helper:publish -- --env production --from-release 0.2.0
      ```

      The official builds are public in the project's
      [GitHub Releases](https://github.com/henriquefps/openlive/releases) (`helper-v0.2.0`; with
      `latest` the script picks the newest and writes that version, never "latest", so the helper
      always speaks your server's protocol). The script checks that the Linux tarball, the Flatpak
      and the signed, notarized macOS disk image exist and are listed in the release's `SHA256SUMS`,
      then uploads only `helper/latest.json` to the instance's private bucket: the GitHub URL and
      SHA-256 of each file. Nothing is copied or built (no Flatpak SDK, no Mac) and the files do not
      go through your Worker: `/download` links the browser straight to GitHub. Until you run it,
      `/download` tells the platform admin this command and everyone else that the helper is not
      available yet.

      The Android app (beta) works the same way, from the `android-v<version>` release:
      `--android-from-release 0.1.5`, alone or together with `--from-release`. It writes
      `helper/android.json`, and the Android card on `/download` then shows "Download APK" with the
      SHA-256; without it the card only links to the Android releases. Both flags are read-only on
      GitHub (no token).

      **A fork with its own releases** passes `--release-repo owner/name` and sets the
      `HELPER_RELEASE_REPO` var of the Worker (`apps/api/wrangler.jsonc`, `env.production.vars`) to
      the same value: the Worker serves a GitHub URL only when it is a release asset of that
      repository, over https.

      **Building it yourself** instead (your own build, or changes that have no release yet; the
      files go to your bucket and the Worker serves them to members):
      `pnpm run helper:publish -- --env production --version 0.2.0` builds the tarball (and the
      Flatpak, when `flatpak-builder` is installed) in the Flatpak SDK and uploads them the same
      way ([packaging/linux/README.md](../packaging/linux/README.md#publish-to-an-instance)). A
      macOS build needs a Mac with Xcode and an Apple Developer ID: build the notarized disk image
      there with `packaging/macos/build-app.sh`, copy it into `dist/`, and add
      `--mac-dmg dist/openlive-helper-<version>-macos.dmg`
      ([packaging/macos/README.md](../packaging/macos/README.md)). Without it that build is
      Linux-only and the macOS card says so.

- [ ] Open `/download` on your instance (signed in, as a member of a space): it shows the
      published version with both files, their SHA-256, the install steps and the pairing command
      with your instance's address filled in.
- [ ] Install the **tarball** (`./install.sh`, into `~/.local`) or the **Flatpak**
      (`flatpak install --user openlive-helper-<version>.flatpak`). Details, what works in the
      Flatpak, and the GStreamer requirements of the tarball:
      [packaging/linux/README.md](../packaging/linux/README.md).
- [ ] Pair it: `openlive-helper pair --instance https://live.example.com`, and approve the device
      in the browser. Then start _Openlive Helper_ from the menu (it sits in the tray).
- [ ] On a **Mac**: open the disk image, drag _Openlive Helper_ to Applications and open it; it
      asks for the instance address, pairs through the browser, asks for Screen Recording, and
      stays in the menu bar (and starts at login).
- [ ] `openlive-helper doctor` reports the desktop, GPU, encoders and an encode test. Attach its
      output to any bug report.
- [ ] In a room, **Go live**, pick a screen or window in the desktop's dialog, and stream.

## 7. Costs in plain words

> [!WARNING]
> **You are responsible for your instance's usage and costs.** Openlive is open source and comes
> with no warranty (AGPL-3.0). The brakes below can fail: any cost owed to Cloudflare is yours,
> whatever the cause. Keep an eye on the admin panel and Cloudflare's dashboard, and set billing
> notifications on your Cloudflare account.

Running Openlive costs **nothing** while your group stays inside Cloudflare's free tiers, which
for most groups means: Realtime under 1,000 GB of egress a month.

- **What uses it:** each viewer watching a stream. Roughly viewers × bitrate × time, plus
  overheads (~1.5× the bitrate and ~15 MB per viewer join). One hour with 6 viewers at
  12 Mbps is ~32 GB by the plain formula, ~49 GB with the overheads: the free tier holds about
  20 to 31 such hours a month.
- **What happens above it:** Cloudflare bills $0.05/GB to the card and does not stop. Openlive
  stops instead, at the **monthly limit you choose** in the admin panel, under _Platform
  settings › Monthly limit_ (`/admin/settings/budget`) ([ADR 0037](adr/0037-monthly-budget-tiers.md)):
  - **Free tier**, 1,000 GB (default, $0);
  - **1,500 / 2,000 / 5,000 GB** (about $25 / $50 / $200 a month at most);
  - **custom** GB (or a monthly dollar amount), or **unlimited**.

  It warns at 70 % and 90 %, turns on economy mode above 90 %, and at 100 % blocks new streams
  (or only alerts, if you choose). Everyone sees a notice once usage passes the free tier.

- **How fast it can grow:** the monthly limit reacts after the fact (the meter flushes every 5
  minutes, then live streams get 10 minutes of grace). A full stream (25 Mbps, 6 viewers) is about
  101 GB an hour, about $5 an hour above the free tier, and a full room of 5 streams about $25 an
  hour. On a paid budget, also set the **maximum live streams across the instance** in the admin
  panel (off by default, [ADR 0056](adr/0056-instance-live-stream-cap.md)): once that many streams
  are live, a new go-live is refused with "This server already has its maximum of N live streams
  at once" until one ends. Streams already live are never cut by it, also when you lower it. It
  is approximate: a stream counts from the moment it goes live, so two go-lives in the same
  minute may both pass, and a stream that ended without a clean stop keeps its place for up to
  15 minutes.

- **Where to see it:** the onboarding and the admin panel have the **cost calculator** (the same
  formula as the meter, [`packages/usage/src/calculator.ts`](../packages/usage/src/calculator.ts)):
  _Platform settings › Monthly estimate_ (`/admin/settings/estimate`), and a summary at the
  bottom of every settings screen that changes it. The cycle's real usage is _Platform › This
  billing cycle_ (`/admin/usage`; exact with the analytics token, estimated without).

### The admin panel: where each thing is

The platform page (`/admin`, platform admins only) is a list of rows; each opens a screen with
its own address, and every screen starts with what it controls and why. On a computer the list
stays on the left and the screen opens on the right; on a phone each screen is its own page.

| Group           | Row (address)                                                      | What it is                                                                                     |
| --------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Usage           | This billing cycle (`/admin/usage`)                                | Bandwidth used, estimate vs. Cloudflare, days left, cost so far and projected                  |
| Cost protection | How cost protection works (`/admin/how-it-works`)                  | Every layer below in the order it acts: what it stops, when, its state now                     |
|                 | Viewers per stream (→ `/admin/settings/streams`)                   | The viewer ceiling: a stream costs at most viewers × bitrate × time                            |
|                 | Viewer brakes (→ `/admin/settings/viewers`)                        | Hidden tabs (60 s) and idle viewers (2 h) stop receiving video                                 |
|                 | Monthly bandwidth limit, At the limit (→ `/admin/settings/budget`) | The Realtime limit, its share used, and block or alerts only                                   |
|                 | Circuit breaker (`/admin/breaker`)                                 | Always on in every Durable Object; the trips of the last 24 hours or 7 days                    |
|                 | Limits brake (`/admin/limits-brake`)                               | Armed, engaged (since, until), released or off; its figures, Release / Engage now, its setting |
|                 | Workers plan (→ `/admin/settings/cloudflare`)                      | Free or Paid, detected or chosen                                                               |
|                 | Cloudflare spending limits (Cloudflare's dashboard)                | Spend Management, outside Openlive (see [The limits brake](#the-limits-brake))                 |
| Cloudflare      | Cloudflare limits (`/admin/limits`)                                | The account's use of each Workers, Durable Objects and D1 limit, Workers Logs, raw answers     |
| Status          | Playback and helpers (`/admin/status`)                             | First frame, freezes, drops, helper figures and top errors, per space                          |
| Spaces          | Spaces (`/admin/spaces`)                                           | Members and estimated use per space; suspend or lift                                           |
| Accounts        | Users, Accounts in no space (`/admin/users`)                       | Every account; sign out, ban, delete                                                           |
| Setup           | Setup wizard (`/admin/setup`)                                      | Done, or the step it stopped at                                                                |
| Settings        | Platform settings (`/admin/settings`)                              | The screens below                                                                              |

Each cost protection row shows the layer's state as its value or badge (_Working_, _Armed_,
_Engaged_, _Off_, _No data_, _Not configured_, _41% used_, _Limit reached_), so a glance at the
list says what works and what does not.

_Platform settings_ (`/admin/settings`): **Live quality** (Streams and quality, AV1; Voice, camera
and chat), **Cost protection** (Monthly limit, Billing cycle and measurement, Viewer brakes, plus
links to the limits brake and the explanation), **Access**, **Cloudflare** (Workers plan) and the
**Monthly estimate**. All screens edit one draft: an edit stays while you move between screens,
the list marks the screens with unsaved changes, and nothing changes until **Save** in the
screen's footer (leaving the settings first asks). Old links such as `/admin/settings#settings-budget`
or `/admin#limits-brake` open the screen that holds that section now.

| Product                       | Free each month                                   | Above it                      |
| ----------------------------- | ------------------------------------------------- | ----------------------------- |
| Realtime (SFU + TURN, shared) | 1,000 GB egress                                   | $0.05/GB, **not blocked**     |
| Workers, Durable Objects, D1  | Daily request and row limits (Workers Free)       | Fail until reset (up to 24 h) |
| R2                            | 10 GB-month, 1M Class A, 10M Class B, free egress | Billed (metered subscription) |
| Analytics Engine (metrics)    | 100,000 data points written, 10,000 queries a day | Limited on Workers Free       |
| Workers Logs                  | 0.5 GB of logs a day (Workers Free)               | Not kept for the rest of day  |

### Workers, Durable Objects and D1 daily limits

On Workers Free, Cloudflare caps each day's Worker requests, Durable Object requests, duration and
SQLite rows read and written, and D1 rows read and written
([DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Normal use
stays far inside them ([ADR 0044](adr/0044-do-writes-in-free-tier.md)); if one is reached anyway,
rooms and the sidebar stop and everyone sees "This instance hit a Cloudflare daily free limit".
The app then waits instead of retrying: the room socket tries again every 15 minutes, and video
asks nothing of the API for the same 15 minutes.

Cloudflare documents that the daily free limits **reset at 00:00 UTC**, but a block has been seen
to last past it (ADR 0044, "Reset seen to lag"): count on it clearing as the last 24 hours' use
drops below the limit, **up to 24 hours**. Nothing on your side lifts it sooner; Workers Paid
bills the same use instead of refusing it.

The admin's **Cloudflare limits** screen (`/admin/limits`) shows each limit for **today (UTC)** and for the **last 24
hours**, with when the figures were read (Cloudflare's analytics lag a few minutes; a window
Cloudflare has no rows for yet says so next to its 0). A figure Cloudflare refuses shows why, with
Cloudflare's own message, and "Raw responses from Cloudflare" under the table shows every query
and its answer: start there if a figure looks wrong.

### The brakes: what each one does

Openlive has several brakes. They are independent: each one watches something different, and any
one of them stopping something is enough. In plain words:

| Brake                                                          | Watches                                                                           | What it does                                                                                                               | When it lets go                                     |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Viewer ceiling** (admin settings)                            | Viewers per stream, bitrate, streams per room                                     | Caps what one stream can cost per hour                                                                                     | Always on                                           |
| **Monthly limit** (Realtime budget)                            | Streaming egress (Cloudflare bills it and never stops it by itself)               | Warns at 70 % and 90 %, economy mode above 90 %, at 100 % blocks new streams; running ones end after 10 minutes            | When the billing cycle turns over                   |
| **Live-stream cap** (admin settings, off by default)           | Streams live at once across the instance                                          | Refuses a new go-live once that many are live; never cuts a live stream ([ADR 0056](adr/0056-instance-live-stream-cap.md)) | When a stream ends                                  |
| **Circuit breaker** (in every room, space and hub)             | One object doing far too much: alarms, requests, messages per minute and per hour | That object alone stops for 10 minutes ([ADR 0053](adr/0053-durable-object-circuit-breaker.md))                            | After the 10 minutes                                |
| **Limits brake** (the **Limits brake** screen)                 | Cloudflare's own figures for the whole account, every 5 minutes                   | Pauses the whole instance: rooms, spaces and live connections refused; login and the admin panel keep working              | 00:00 UTC, the end of the billing cycle, or by hand |
| **Cloudflare spend caps** (Workers Paid, Cloudflare dashboard) | The account's Workers and Durable Objects bill beyond the included amounts        | Blocks those products for the **whole account**, every project on it, until the billing cycle ends                         | The next billing cycle                              |

The limits brake is there so the last row never happens: it stops Openlive while your other
projects still have room.

#### The limits brake in detail

Every 5 minutes the instance reads Cloudflare's figures and stores them, so the admin panel shows
them without asking Cloudflare ([ADR 0054](adr/0054-limits-monitor-and-brake.md)). It needs the
analytics token the usage cron already uses (`CLOUDFLARE_API_TOKEN` with Account Analytics: Read,
and `CLOUDFLARE_ACCOUNT_ID`); without them it does nothing.

- **Alerts:** the platform admins get an e-mail (through Resend, like the login link) when a
  limit reaches 50 %, 70 % and the brake's share, each once a day. If the instance reads no
  figure at all for 30 minutes (the token lost its permission, Cloudflare's API is down), they get
  an e-mail saying so, once a day: while it is blind the brake cannot engage by itself.
- **On Workers Free:** at **80 %** of any daily limit by default (50 to 95 %, on the admin panel's
  **Limits brake** screen, `/admin/limits-brake`), Openlive pauses itself until 00:00 UTC: rooms,
  spaces and live connections are refused with "Paused by this instance's limits brake", and login
  and the admin panel keep working. The rooms that were awake close their sockets and stop their alarms.
- **Why below 100 %:** Cloudflare's figures are for your **whole account**. If you run other
  Workers on the same account, a runaway Openlive at 100 % would stop them too; the brake leaves
  them the rest.
- **On Workers Paid** Cloudflare bills use beyond the included amounts instead of refusing it,
  unless you set its **spend caps** (dashboard → Billing → Spend Management, the last row of the
  admin's _Cost protection_ group), which block Workers or Durable Objects for the whole account
  until the next billing cycle and cover nothing else: not Realtime, D1 or R2
  ([Spend Management](https://developers.cloudflare.com/billing/manage/spend-management/)). The brake
  counts the same **billing cycle** Cloudflare does: it reads the cycle from the account's
  Workers Paid subscription (the token needs Billing Read), else uses the reset day you set in the
  admin settings, else the calendar month. The screen shows which. It can engage on three things,
  any of them:
  - **the share of the included amounts** (on by default): at 80 % of what Workers Paid includes
    in the cycle (requests, CPU time, Durable Object requests, duration and rows, D1 rows), it
    pauses until the cycle ends. This alone stops Openlive before any overage.
  - **USD per day:** when today's overage at list prices reaches this amount, it pauses until
    00:00 UTC.
  - **USD per cycle:** when the cycle's overage at list prices reaches this amount, it pauses until
    the cycle ends. Cloudflare's spend caps are per cycle too, so this is the one to keep below them.
- **Release** lifts the pause and holds back only what engaged it (that figure over that window)
  until 00:00 UTC; any other figure, and the USD caps, can still engage it. **Engage now** pauses
  the instance by hand until 00:00 UTC.
- **Turning it off** keeps the alerts but stops nothing before Cloudflare does; the screen warns
  you.

#### Recommended values on Workers Paid

With Cloudflare spend caps of **$5 for Workers** and **$2 for Durable Objects**:

| Setting (Limits brake screen) | Value    | Why                                                                                          |
| ----------------------------- | -------- | -------------------------------------------------------------------------------------------- |
| Engage at (% of a limit)      | **80**   | Leaves 20 % of the included amounts to your other projects and to the 5-minute lag           |
| Share of the included amounts | **On**   | Stops before any overage                                                                     |
| USD per day                   | **0.05** | A safety net if the share is ever turned off: 30 days × $0.05 stays under the caps           |
| USD per cycle                 | **1.50** | Below the smaller cap ($2), so the brake stops Openlive before Cloudflare blocks the account |

Also set Cloudflare's own e-mail alerts: a budget alert, alerts without blocking at about half of
each spend cap, and **billing usage notifications** (dashboard → Notifications → Add → "Usage
Based Billing") for what the spend caps do not cover: Realtime egress, R2 and D1.

### Workers Logs

Cloudflare keeps the instance's logs ([Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)):
one **log event** for every invocation of the Worker or a Durable Object (each request, each
WebSocket message a room or the sidebar receives, each alarm and each cron run) plus one per
`console` line. Since 1 December 2026 Cloudflare bills logs by
[volume](https://developers.cloudflare.com/observability/pricing/): Workers Free takes in 0.5 GB a
day and stops keeping logs at the limit until 00:00 UTC; Workers Paid includes 50 GB per billing
cycle, then $0.25/GB. **Nothing in Openlive stops**: only the logs stop or cost. Cloudflare does
not report the volume, so the panel estimates events and counts each as 2.5 KB, on the large side:
on Free that is 200,000 events a day.

The instance logs a **sample**: `head_sampling_rate` 0.1 by default, so one invocation in ten is
kept with all its lines. A busy group's day (about 150,000 events unsampled) then writes about
15,000. Errors are still counted in full by the Worker's own metrics (the status page), and
Openlive logs only warnings and errors, never per message. To change the rate, run the setup again
with `--log-sampling <0..1>` (`1` keeps everything, for a Workers Paid account or while you debug
something; `0` keeps nothing); the instance remembers it in `apps/api/.instance.<env>.json`. The
admin's **Cloudflare limits** screen shows the day's estimate (invocations × the rate) against the
limit.

Price pages: [Realtime](https://developers.cloudflare.com/realtime/sfu/platform/pricing/),
[Workers](https://developers.cloudflare.com/workers/platform/pricing/),
[D1](https://developers.cloudflare.com/d1/platform/pricing/),
[R2](https://developers.cloudflare.com/r2/pricing/).

## 8. Keep it running

### Update

```sh
git pull
pnpm install
pnpm run setup -- --yes        # add --env <name> for another instance
```

A new helper version: `pnpm run helper:publish -- --from-release <x.y.z>` (above, step 6), or
`--version <x.y.z>` for your own build. The page offers the one in `helper/latest.json`; builds
uploaded earlier stay in the bucket under `helper/<version>/`. Without a `--version` and without a
`helper-v*` git tag, a build publishes the project version (the root `package.json`).

### Versions

The project version is the root `package.json` `version`; `apps/` and `packages/` carry a copy
(a test fails when one drifts). Bump them together with `pnpm run version:set <x.y.z>`. The Go
helper takes its version when it is built (`helper:publish`).

`GET /api/health` answers `{ ok, version, commit, builtAt }`, and the home page shows
"Server version 0.1.0 (c820e1f)". `pnpm run setup` sets `commit` (the short git commit, with
`-dirty` when tracked files have uncommitted changes) and `builtAt` (an ISO time) as the Worker
vars `APP_COMMIT` and `APP_BUILT_AT` in the generated config; under `wrangler dev` they are `dev`
and empty. Nothing else about the checkout, such as the branch or the author, is sent.

### The mobile app

Nothing to configure. The Worker serves what the Openlive app needs (docs/adr/0049): the instance
description at `/.well-known/openlive.json` (its address, version and protocol range; no personal
data), the app's login (`/app/authorize`, through your usual Discord or e-mail login) and its
tokens. People add your instance in the app by its address, by the QR code in Settings → "Use the
mobile app" (`/settings/mobile-app`), or by opening an invite on their phone ("Open in app"). Each phone appears in their
Settings → Sessions (`/settings/sessions`) as "Openlive app · <device>", where they can revoke it. App tokens never get
the platform admin's powers: administer the instance from a browser.

Give the instance a name and an icon of its own under **Platform settings**, **Name and icon**: the
app shows them in place of the address and the Openlive logo, and the web shows them where people
sign in, always with the address beside them.

The app can notify people while it is closed, through a free Firebase project of yours:
[push-notifications.md](push-notifications.md) has the steps. It is optional.

### Notifications in the web app

Nothing to configure. The web app notifies a browser while it is closed (someone mentions you, or a
stream starts in a room you can enter) once its person turns that on in Settings → Notifications. The
instance makes its own keys and keeps them encrypted in its database. The browser's push service
(Google, Mozilla, Apple or Microsoft) delivers the message without being able to read it
(docs/adr/0066).

- **On an iPhone or iPad** it works from iOS 16.4, and only with the web app on the Home Screen: in
  Safari, Share, then Add to Home Screen. The app shows how.
- **The Android app is separate** and needs the Firebase project above. Someone with both on one phone
  gets both notifications, each with its own switches.

### Change the address

Run the setup with the new `--domain` or `--workers-dev <same Worker name>`. It notes the change:
add the new Discord redirect, verify the new sender domain in Resend if the sender follows, and
tell your users and helpers (`openlive-helper pair --instance <new address>`). The Worker name is
never changed: a new name is a new instance (`--env`).

### Rotate secrets

Edit the value in `apps/api/.secrets.<env>` and run the setup again; the deploy uploads it with
the code. To change one secret without a deploy, pipe it from stdin so it never shows:

```sh
cd apps/api
printf %s "$NEW_VALUE" | pnpm exec wrangler secret put RESEND_API_KEY \
  --config wrangler.production.generated.jsonc --env production
```

Then update the secrets file too, or the next setup run puts the old value back.

- `SESSION_SECRET`: rotating it signs everybody out. The web app's notification keys are made again
  too; each browser gets notifications again after the web app is next opened there.
- `REALTIME_APP_TOKEN`, `TURN_KEY_TOKEN`: Cloudflare can't show them again. Clear both lines of
  the pair, run the setup to create a new one, then delete the old one
  (`pnpm --filter @openlive/setup exec cf realtime sfu apps delete <old-id>`, or
  `cf realtime turn keys delete <old-id>`).
- `INSTALL_CODE`: only matters until the admin account exists.
- `TURNSTILE_SECRET_KEY`: `pnpm --filter @openlive/setup exec cf turnstile widgets rotate-secret
<TURNSTILE_SITE_KEY>` prints a new one; put it in the file and run the setup.

### Restore the database

Openlive has no backup of its own ([ADR 0021](adr/0021-backup-out-of-scope.md)). D1 Time Travel
restores the database to any minute of the last 7 days on Workers Free (30 on Workers Paid):

```sh
cd apps/api
pnpm exec wrangler d1 time-travel restore DB --timestamp=<RFC 3339 time or Unix timestamp> \
  --config wrangler.production.generated.jsonc --env production
```

### Remove everything

Names below are the defaults; yours are in `apps/api/.instance.<env>.json`.

```sh
cd apps/api
C="--config wrangler.production.generated.jsonc --env production"
pnpm exec wrangler delete $C                       # the Worker, its route and its secrets
pnpm exec wrangler d1 delete openlive $C           # the database
pnpm exec wrangler r2 bucket delete openlive-thumbnails   # empty it first in the dashboard
pnpm --filter @openlive/setup exec cf realtime sfu apps delete <REALTIME_APP_ID>
pnpm --filter @openlive/setup exec cf realtime turn keys delete <TURN_KEY_ID>
pnpm --filter @openlive/setup exec cf turnstile widgets delete <TURNSTILE_SITE_KEY>
rm .secrets.production .instance.production.json wrangler.production.generated.jsonc
```

### Cloudflare features that inject scripts

Some zone features add scripts to every HTML page Cloudflare proxies. Openlive's Content Security
Policy allows only its own scripts and Turnstile's (`script-src 'self'
https://challenges.cloudflare.com`, for the login challenge), so the browser would block them and
fill the console with CSP errors. Openlive therefore sends **`Cache-Control: no-cache, no-transform`**
on its HTML (the app's `index.html`, which is also what every deep link gets, and every other
static file but the hashed `/assets/*`), and `no-store, no-transform` on the Worker's own
responses. Cloudflare documents that `no-transform` stops these injections, so you can leave them
on for the rest of the zone:

| Feature                                                                | With `no-transform`                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Web Analytics automatic setup (`beacon.min.js`)                        | Not injected ([docs][wa])                                            |
| JavaScript Detections (Bot Fight Mode, `/cdn-cgi/challenge-platform/`) | Not injected ([docs][jsd])                                           |
| Email Address Obfuscation (`email-decode.min.js`)                      | Not applied ([docs][eo])                                             |
| Rocket Loader                                                          | Not documented either way; same-origin, so the CSP allows its script |
| Compression and Polish                                                 | Turned off for those responses ([docs][cc])                          |

[wa]: https://developers.cloudflare.com/web-analytics/get-started/
[jsd]: https://developers.cloudflare.com/bots/additional-configurations/javascript-detections/
[eo]: https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/
[cc]: https://developers.cloudflare.com/cache/concepts/cache-control/

The last row is why `/assets/*` (the JavaScript and CSS, named by content hash) does not carry
`no-transform`: it gets `public, max-age=31536000, immutable` and Cloudflare keeps compressing
it. The few HTML and small static files that lose edge compression are tiny. The Web Analytics beacon would also send
every visitor's page views to a third party; Openlive has its own metrics (the admin overview and
each space's Status tab).

If you still see CSP errors for `beacon.min.js` or `/cdn-cgi/challenge-platform/` after a deploy:

- The browser or Cloudflare cache holds an older copy of the page: purge the cache and reload.
- A **Transform Rule** (_Rules → Transform Rules → Modify Response Header_) or a **Cache Rule**
  that sets or removes `Cache-Control` on the zone overrides the header. Exclude the Openlive
  hostname from it.
- Web Analytics may also be set up _manually_ (a snippet you pasted into a page): Openlive's pages
  have none, so nothing to do.
- As a last resort, switch the feature off for the zone: Web Analytics → **Manage site** →
  automatic setup **Disable**; Bot Fight Mode off under _Security → Settings_ → **Bot traffic**
  (on the Free plan JavaScript Detections cannot be turned off on its own, and the helper is not a
  browser: it cannot run a challenge). The dashboard labels move from time to time.

The setup does not check these settings: the token it signs in with (wrangler's) cannot read them.

## 9. Troubleshooting

Real problems seen while deploying Openlive, most frequent first.

**Cloudflare API answered 500 / "internal error" in the middle of the setup.** A transient error
on Cloudflare's side. The setup retries its reads by itself; if a create or the deploy failed, it
printed what was already done. Run the same command again: it continues and creates nothing twice.

**The new domain does not open ("server not found"), but the deploy said it is deployed.** The
custom domain's DNS record is new, and your computer or router may still cache "no such name".
Check through Cloudflare's resolver directly:

```sh
curl --doh-url https://cloudflare-dns.com/dns-query https://live.example.com/api/health
```

If that answers `{"ok":true,…}`, the instance is fine and only your local DNS is late: wait a few
minutes, flush the cache (`resolvectl flush-caches` on systemd-resolved), or turn on DNS over
HTTPS in the browser (Firefox: Settings → Privacy & Security → DNS over HTTPS; Chrome: Settings →
Privacy and security → Security → Use secure DNS).

**The browser console shows "Content Security Policy" errors for `beacon.min.js` or
`/cdn-cgi/challenge-platform/`.** Scripts Cloudflare injects, not Openlive's; see
[Cloudflare features that inject scripts](#cloudflare-features-that-inject-scripts).

**Discord says "Invalid OAuth2 redirect_uri".** The redirect in the Discord application is not
exactly `https://<your address>/api/auth/discord/callback`: `https`, no trailing slash, the same
host as the address the setup printed (a workers.dev address includes your subdomain). Fix it
under OAuth2 → Redirects and **Save Changes**; no redeploy needed.

**The magic link e-mail reaches only you, or never arrives.** The sender's domain is not verified
in Resend: until it is, Resend delivers only to the address of the Resend account. Open Resend →
Domains, add the missing DNS records in the Cloudflare dashboard, and wait for **Verified**. The
sender must be on that domain (`--email-from`, or `login@<your domain>` by default). On a
workers.dev address there is no default sender: pass `--email-from` with a verified domain.

**The helper's screen-sharing dialog never shows (Wayland).** The dialog belongs to the desktop
(xdg-desktop-portal), not to the helper.

- Install your desktop's portal backend (`xdg-desktop-portal-kde`, `-gnome`, `-wlr` or
  `-hyprland`) and log out and in.
- A restored source (the web's "Last: …", or `stream` without `--pick`) shares again **without**
  the dialog on purpose. Choose "choose a screen/window" in the web (or `--pick`) to see it.
- It may open behind other windows: check the taskbar.
- `openlive-helper doctor` reports the portal and the desktop it found.

**"cf realtime turn keys create returned no id or token" (fixed).** The first version of the
setup read the TURN key's token from a field `cf` does not return (it is `secret`, as for the SFU
app), so the key was created but its token lost (fixed in #19). If your secrets file has
`TURN_KEY_ID` without `TURN_KEY_TOKEN`, or the setup says they must be set together: update
(`git pull`), clear both lines, run the setup (it creates a new key), then delete the old key
(`pnpm --filter @openlive/setup exec cf realtime turn keys delete <old-id>`).

**`pnpm setup` printed something about `PNPM_HOME` and did nothing.** That is pnpm's built-in
command. Openlive's is `pnpm run setup` (arguments after `--`).

**"env production is the instance of Worker openlive".** You asked for another Worker name
(`--workers-dev other` or `--name other`) in an environment that already has an instance. The
setup never renames a Worker; a second instance needs its own `--env`.

**The deploy fails with wrangler error 10089 (Analytics Engine).** The account has not opted in
to Workers Analytics Engine, which Openlive's metrics use. Turning it on in the dashboard is not
enough by itself: open `https://dash.cloudflare.com/<account id>/workers/analytics-engine`, click
through the Analytics Engine page and **create a dataset** there (any name, on the _Create
Binding_ screen). Only then does the opt-in take effect. Meanwhile the setup deploys without the
metrics binding by itself (it prints that link and "metrics are off until Analytics Engine is
enabled"); everything else works. Run the setup again once it is enabled. `--no-metrics` deploys
without the binding on purpose.

**"R2 is not enabled on this account".** Dashboard → R2 Object Storage → enable it (the card is
asked for once; it stays free within the free tier).

**"the account has no workers.dev subdomain yet".** Dashboard → Workers & Pages: the first visit
asks you to pick the subdomain. Then run the setup again.

---

Screenshots: each `screenshot:` comment above marks an image still to capture. They are taken by a
script, never drawn or edited by hand, so they stay current:
`pnpm --filter @openlive/setup screenshots` lists them and where each comes from (a stub for now,
[scripts/setup/src/screenshots.ts](../scripts/setup/src/screenshots.ts)).
