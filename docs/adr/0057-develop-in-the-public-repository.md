# 0057. Develop in the public repository

- Status: Accepted
- Date: 2026-12-19
- Source: Henrique's decision of 2026-12-19; supersedes ADR 0011

## Context

ADR 0011 kept the repository private during Phase 0 so experiments could be tried and thrown away,
and public afterwards. Phase 0 is long over and the project is public, but its history carries
what a private repository could afford: throwaway experiments, machine names, personal e-mails in
early commits, security notes written while findings were still open. Keeping a private
repository next to the public one means every change has two homes, and outside pull requests
have to be carried over by hand.

## Decision

- Openlive is developed in **one repository, the public one**: issues, pull requests, CI, releases
  and the maintainer's own work all happen there.
- The history of the earlier private repository is **not published**. The public repository
  starts from a tree that was cleaned for it: plans and ADRs included, personal data removed.
- The ADRs (`docs/adr/`, English) and the working plans (`docs/planos/`, Portuguese) are part of
  the repository.
- A **leak check** (`pnpm leak-check`, `scripts/leak-check/`) looks at every tracked file for
  personal domains and e-mail addresses, machine names, VPN addresses, home paths, ids of a real
  instance (read from the git-ignored instance files of the local checkout) and secret patterns.
  It runs in CI on every pull request and in a **pre-push hook** (`.githooks/pre-push`, enabled by
  `pnpm install` through `core.hooksPath`) on every commit being pushed, so a leak is caught
  before it leaves the machine.
- Deploys of a real instance keep running from a local clone, with the instance files
  (`apps/api/.instance.*.json`, `.secrets.*`, `wrangler.*.generated.jsonc`) git-ignored.
  Notes that only apply to one machine or instance go in `CLAUDE.local.md`, also git-ignored.

## Consequences

- Every change, the maintainer's included, is public as soon as it is pushed: a pushed leak cannot
  be taken back, which is why the check runs before the push and not only in CI.
- Contributors and the maintainer follow the same flow (CONTRIBUTING.md), and the plans and ADRs
  that explain the code are next to it.
- The pre-push hook depends on `pnpm install` having run (or `git config core.hooksPath
.githooks`), and can be skipped with `--no-verify`; CI is the backstop.
- The leak check finds patterns, not meaning: a new kind of personal data needs a new rule.
