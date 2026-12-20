# 0014. Visual identity: hfps

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 14; §10 "Design: identidade visual hfps"

## Context

The product should look like a product, not a prototype (§1, principle 4). Henrique already has an
app identity defined as agent skills.

## Decision

Openlive uses the **hfps identity**: the `hfps-app-ui` skill for the web interface (shadcn/ui
`radix-vega`, olive OKLCH tokens, Inter, Phosphor icons, inset layout, state colours only through
tokens, WCAG AA in both themes, theme follows the system) and `hfps-repo-assets` for the app icon,
favicon, PWA icons and social preview. The skills live outside the repository; what the code
follows from them is written down in `apps/web/README.md` and the components. The player is the exception: the video area is always black.

## Consequences

- The skill was written for data-heavy tools, so some Openlive screens are adaptations (§10 maps
  each one).
- Open question: keep the olive `primary` for the "live" indicator, or add a local `--live` red
  token (§26 "Ainda em aberto" item 5).
