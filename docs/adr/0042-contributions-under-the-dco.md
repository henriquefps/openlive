# 0042. Contributions under the DCO, not a CLA

- Status: Accepted
- Date: 2026-10-28
- Source: Henrique's decision of 2026-10-28 (task G3); PLANO.md §17.3 and §26 "Ainda em aberto"
  item 1; PLANO-OPEN-SOURCE.md §3.1 and §5 question 1; completes ADR 0006

## Context

ADR 0006 licensed Openlive under the AGPL-3.0 and left one question open: how outside
contributions come in. The usual options are a contributor license agreement (CLA) or copyright
assignment, which give the project rights over each contribution, and the Developer Certificate
of Origin (DCO). It had to be settled before the repository goes public, because a policy is hard
to apply to contributions already merged.

PLANO-OPEN-SOURCE.md §5 weighed the two: the DCO, a `Signed-off-by` line in each commit with no
transfer of rights and no document to sign, drives fewer contributors away; a CLA adds paperwork
for every contributor and a rights transfer the project has no use for. It proposed the DCO.

## Decision

Outside contributions are accepted under the **Developer Certificate of Origin 1.1**. Every
commit in a pull request carries `Signed-off-by: Name <e-mail>` (`git commit -s`). Contributors
keep their copyright and license their work under the AGPL-3.0, like the rest of the project.
There is no CLA and no copyright assignment.

## Consequences

- A `DCO` workflow (`.github/workflows/dco.yml`, `KineticCafe/actions-dco` pinned by commit)
  fails a pull request with an unsigned commit. CONTRIBUTING.md explains how to sign off and how
  to fix a branch.
- Commits on `main` from before 2026-10-28 are not signed off, and history is not rewritten for
  it: the check only applies to new pull requests, the maintainer's and the agents' included.
- Every contributor keeps the copyright of their code, so the AGPL-3.0 stays the license of the
  whole project: changing it would need the consent of each of them.
- Sign-offs carry the contributor's name and e-mail into public history; a GitHub noreply address
  is fine.
