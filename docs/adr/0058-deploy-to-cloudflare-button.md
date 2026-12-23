# 0058. Deploy to Cloudflare button: root config, provider credentials sealed in D1

- Status: Accepted
- Date: 2026-12-19
- Source: task "Deploy to Cloudflare button" (2026-12-19); PLANO-OPEN-SOURCE.md §2.2

## Context

`pnpm run setup` deploys an instance from a local clone: it needs Node, pnpm, two Cloudflare logins
and a terminal. The Deploy to Cloudflare button needs none of that. As documented on 2026-12-19
([Deploy buttons](https://developers.cloudflare.com/workers/platform/deploy-buttons/),
[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)):

- it copies a public repository into the deployer's GitHub account and connects Workers Builds to
  that copy, which runs the `build` and `deploy` scripts of package.json at the repository root,
  with the Wrangler version that package.json pins;
- it reads the Wrangler config at the root, lets the deployer rename the Worker and the
  resources, creates D1 databases, R2 buckets and Durable Objects and writes their ids into the
  copy. It cannot create a Realtime SFU app, a TURN key, a Turnstile widget or a custom domain;
- it asks for the secrets listed in `.dev.vars.example`, described by package.json
  `cloudflare.bindings`;
- D1 migrations run only if the `deploy` script runs them; the copy never hears from upstream again.

A button instance therefore starts without Realtime, without a login method (Discord and Resend
keys exist only after the deployer makes them) and without knowing its own address.

## Decision

- **A root `wrangler.jsonc`** mirrors `env.production` of apps/api/wrangler.jsonc (the setup's
  template), with paths from the root, `workers_dev: true` and a default Worker name
  (`my-openlive`) that is not the maintainer's. A test (scripts/setup/test/config.test.ts) fails
  when the two drift. The root `deploy` script is
  `wrangler d1 migrations apply DB --remote && wrangler deploy`; `build` is the existing one.
- **Three prompted secrets:** `SESSION_SECRET`, `INSTALL_CODE` and `CREDENTIALS_KEY`, empty in
  `.dev.vars.example` so the button never offers a known default.
- **First run:** while the instance has an install code, no platform admin and no login method,
  `POST /api/admin/first-run` turns the install code alone into the admin's account (with an
  e-mail identity, so the magic link reaches it later) and signs it in. Wrong codes are rate
  limited per IP and for the whole instance. The deployer typed the code, so the first run
  refuses one shorter than 20 characters (`install_code_too_short`) until a longer one is set in
  the Worker's settings.
- **Provider credentials in D1, sealed.** The onboarding's provider card takes a Cloudflare API
  token (Account → Cloudflare Realtime → Edit, Account → Turnstile → Edit), creates the Realtime
  SFU app, the TURN key and a managed Turnstile widget for the instance's own hostname, and stores
  their ids and secrets in one `platform_settings` row, AES-GCM with a key derived (HKDF-SHA-256)
  from the `CREDENTIALS_KEY` Worker secret, which is never stored in D1. Without the key nothing
  is stored or read (fail closed). The provisioning token is used for that request only and never
  kept. The usage cron and the limits monitor need a token with Account Analytics: Read; the
  deployer pastes a second, read-only token for that, which is stored. Resend and Discord keys can
  be pasted in the same card. The address the onboarding ran on becomes the stored `APP_ORIGIN`;
  before that, an instance without `APP_ORIGIN` answers on its own https address.
- **Env wins.** Every handler, the cron and the room's SFU calls see the Worker's env plus the
  stored groups none of whose names env sets (a pair is never half env, half D1). An instance made
  by `pnpm run setup` has no `CREDENTIALS_KEY`, so it never reads the row and behaves as before.
- **Updates through a workflow in the copy.** The button's copy arrives without
  `.github/workflows/`, so the deployer adds this one file once (docs/self-host.md).
  `.github/workflows/sync-upstream.yml` merges
  upstream main into the copy once a day and on demand and pushes it, so Workers Builds deploys
  it. It keeps the copy's names and ids in wrangler.jsonc and leaves `.github/workflows/` alone;
  a conflict with the deployer's own change stops it without pushing. It does nothing in the
  upstream repository.

## Consequences

- An instance can be deployed and set up from a browser only; the setup stays the path for custom
  domains and for whoever wants its secrets in Worker secrets.
- A direct merge rather than a pull request: unattended instances get fixes without anyone
  reviewing a PR, and a PR branch would make Workers Builds build previews. The cost is that a bad
  upstream commit reaches every copy within a day; upstream main is CI-checked, and Workers
  rollbacks undo a deploy.
- D1 now holds provider secrets. Someone with the database but not the Worker's secrets reads
  nothing; someone with both can read them, as with Worker secrets. Losing `CREDENTIALS_KEY` loses
  the stored keys (the card says so and accepts them again).
- The first-run form makes the install code a password while the instance is unclaimed, as the
  claim already did; the deployer must choose a long one.
- A workflow's token may not change workflow files, so the copy's workflows do not follow upstream
  by themselves, and GitHub turns off the schedule of a public repository after 60 days without
  activity.
