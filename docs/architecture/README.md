# How Openlive works

An explainer of the Openlive architecture for a technical friend or a contributor who has never
seen the project, in two forms with the same content and diagrams (plus a one-page A4 summary, `openlive-architecture-sheet.pdf`):

- `openlive-architecture.html`: a single-page article. Self-contained, works offline, light and
  dark.
- `openlive-architecture.slides.md`: a 24-slide Marp deck, rendered to
  `openlive-architecture.slides.html` and `openlive-architecture.slides.pdf`.

Every number in both comes from [`evidence.md`](evidence.md), with its source in this repository
(the Phase 0 report, ADRs, code, PR bodies). Update `evidence.md` first when a number changes.

## Files

| File                               | What                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `*-diagram.html`                   | The four diagrams, the only source of each (HTML + inline SVG)         |
| `shared.css`                       | The hfps stylesheet the diagram pages link                             |
| `slides-assets/<name>.png`         | Each diagram exported at 2x for the deck                               |
| `slides-assets/<name>.svg`         | Each diagram as a standalone SVG (generated)                           |
| `inline-diagrams.mjs`              | Copies each diagram's SVG into the article and writes the `.svg` files |
| `openlive-architecture.html`       | The article; the SVG between the `diagram:` markers is generated       |
| `openlive-architecture-sheet.html` | One A4 sheet: the diagram, every piece and its role; printed to `.pdf` |
| `openlive-architecture.slides.md`  | The deck source, for Marp with the `hfps` theme                        |

The styles follow the hfps identity (ADR 0014). Re-rendering the diagrams and the deck needs two
files that are not in this repository: the hfps renderer (`render.mjs`, a headless-Chrome
screenshot of one element at 2x) and the hfps Marp theme (`hfps-theme.css`). Point `R` and `THEME`
at them.

## Re-render

Needs Node 26 and Google Chrome (or Chromium). Run from this folder; set `CHROME` and
`CHROME_PATH` if Chrome is not at a standard path (for example `/usr/bin/google-chrome-stable`).

After changing a diagram:

```sh
for n in big-picture stream-lifecycle access-layers cost-brakes; do
  node "$R" $n-diagram.html slides-assets/$n.png "figure svg"
done
node inline-diagrams.mjs
```

Then look at each PNG: overlapping lines, text leaving a box, a label over an arrow.

After changing the A4 sheet (it must stay one page; check with `pdfinfo`):

```sh
google-chrome-stable --headless=new --no-pdf-header-footer --virtual-time-budget=4000 --print-to-pdf=openlive-architecture-sheet.pdf openlive-architecture-sheet.html
```

After changing the deck (or a diagram):

```sh
npx -y @marp-team/marp-cli@4.5.1 --theme $THEME --allow-local-files --html openlive-architecture.slides.md -o openlive-architecture.slides.html < /dev/null
npx -y @marp-team/marp-cli@4.5.1 --theme $THEME --allow-local-files --html openlive-architecture.slides.md -o openlive-architecture.slides.pdf < /dev/null
```

To check every slide, render them to PNG in a scratch folder and look at each one:

```sh
npx -y @marp-team/marp-cli@4.5.1 --theme $THEME --allow-local-files --html --images png openlive-architecture.slides.md -o /tmp/slides/s.png < /dev/null
```

Before committing: no emoji and no em dash in any of these files, and every number on a slide or
in the article matches `evidence.md`.
