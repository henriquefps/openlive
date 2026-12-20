#!/usr/bin/env node
// Copies the SVG of each <name>-diagram.html into the article (between
// <!-- diagram:<name> --> and <!-- /diagram:<name> -->) and writes a standalone
// slides-assets/<name>.svg with the light tokens embedded.
//
//   node inline-diagrams.mjs        (run from docs/architecture)
//
// The diagram pages stay the only source; the article and the .svg files are generated.
import { readFileSync, writeFileSync } from 'node:fs';

const NAMES = ['big-picture', 'stream-lifecycle', 'access-layers', 'cost-brakes'];
const ARTICLE = 'openlive-architecture.html';

// The :root tokens and the diagram rules of shared.css, for the standalone files.
const shared = readFileSync('shared.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = shared
  .split('}')
  .map((b) => b.trim())
  .filter(Boolean)
  .map((b) => b + ' }');
const tokens = blocks.find((b) => b.startsWith(':root')).replace(':root', 'svg');
const diagramRules = blocks.filter((b) =>
  /^(\.node|\.label-bg|\.branch-label|\.edge-label|path\.edge|\.lane)/.test(b),
);
const standaloneStyle = [
  tokens,
  'text { font-family: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }',
  ...diagramRules,
].join('\n');

let article = readFileSync(ARTICLE, 'utf8');
for (const name of NAMES) {
  const page = readFileSync(`${name}-diagram.html`, 'utf8');
  const match = page.match(/<svg[\s\S]*?<\/svg>/);
  if (!match) throw new Error(`no <svg> in ${name}-diagram.html`);
  // Unique marker ids, since four diagrams share one article.
  const svg = match[0]
    .replaceAll('id="arrow"', `id="arrow-${name}"`)
    .replaceAll('url(#arrow)', `url(#arrow-${name})`);

  const standalone = svg
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace(/(<svg[^>]*>)/, `$1\n<style>\n${standaloneStyle}\n</style>`);
  writeFileSync(`slides-assets/${name}.svg`, standalone + '\n');

  const start = `<!-- diagram:${name} -->`;
  const end = `<!-- /diagram:${name} -->`;
  const from = article.indexOf(start);
  const to = article.indexOf(end);
  if (from < 0 || to < 0) throw new Error(`markers for ${name} not found in ${ARTICLE}`);
  article = article.slice(0, from + start.length) + '\n' + svg + '\n' + article.slice(to);
  console.log(`${name}: slides-assets/${name}.svg, inlined`);
}
writeFileSync(ARTICLE, article);
