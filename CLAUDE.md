# Openlive: notes for agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) first: running it locally, what CI runs and the
conventions. Machine- or instance-specific notes go in `CLAUDE.local.md` (git-ignored), never here.

## Layout

- `apps/api`: the Worker (Hono), its Durable Objects and the D1 migrations. `apps/web`: the React
  web app. `apps/mobile`: the React Native app.
- `packages/protocol`: the room protocol (JSON Schema, generated TS and Go types; never edit the
  generated files). `packages/client`, `packages/usage`: code shared by the apps.
- `helper/`: the native helper (Go, plus the Swift sidecar for macOS). `packaging/`: its packages.
- `scripts/`: self-host setup, releases, screenshots, the leak check.
- `docs/`: protocol, self-hosting, observability, architecture; `docs/adr/` (decisions, English)
  and `docs/planos/` (working plans, Portuguese).

## Rules

- Every commit is signed off (`git commit -s`); CI checks the DCO.
- English in code, comments, commit messages and docs; the plans in `docs/planos/` stay in
  Portuguese.
- A change that sets a direction (architecture, dependencies, product rules) gets an ADR in
  `docs/adr/`, following the template in its README. To change a decision, write a new ADR and mark
  the old one superseded.
- Cite plans and ADRs in comments and docs at the end of a phrase: `(PLANO.md §8.5)`,
  `(PLANO-CONTROLE-REMOTO.md §0)`, `(ADR 0026)`.
- No personal data in the repository: no personal domains, e-mail addresses, machine names, VPN
  addresses, home paths or ids of a real instance. Use `openlive.example.com` and
  `00000000-0000-0000-0000-000000000001`-style ids in examples. The only allowed uses of the
  maintainer's domain are the app ids (`dev.hfps.OpenliveHelper`, the `dev.hfps.openlive.*` D-Bus
  names, `dev.hfps.openlive`) and `contact@hfps.dev`.
- `pnpm leak-check` enforces that over every tracked file. CI runs it on every pull request and
  the pre-push hook (`.githooks/pre-push`, enabled by `pnpm install`) runs it on every commit you
  push. Run it before opening a pull request.
- Instance files stay git-ignored: `apps/api/.instance.*.json`, `.secrets.*`,
  `wrangler.*.generated.jsonc`, `.dev.vars`.
