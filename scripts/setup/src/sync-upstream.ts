// SPDX-License-Identifier: AGPL-3.0-only
// Brings a Deploy to Cloudflare copy of Openlive up to date with upstream (ADR 0058), run by
// .github/workflows/sync-upstream.yml: `node scripts/setup/src/sync-upstream.ts <ref>` merges
// `<ref>` (upstream main, fetched) into the checked-out branch and leaves a merge commit, or
// nothing when it is already in. Pushing is the workflow's job.
//
// - The copy's root wrangler.jsonc names its own Worker and resources (the button wrote them), so
//   upstream's version is taken and those values are written back into it.
// - .github/workflows/ stays as it is: a workflow's token may not change workflow files.
// - After the first sync, any other conflict (a change of your own that upstream also changed)
//   stops the sync with nothing committed: resolve it by hand.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { applyEdits, modify, parse } from 'jsonc-parser';

const CONFIG = 'wrangler.jsonc';
const WORKFLOWS = '.github/workflows';

interface Raw {
  name?: string;
  account_id?: string;
  routes?: unknown;
  workers_dev?: boolean;
  d1_databases?: { binding?: string; database_name?: string; database_id?: string }[];
  r2_buckets?: { binding?: string; bucket_name?: string }[];
  vars?: Record<string, unknown>;
}

const read = (text: string) => parse(text, [], { allowTrailingComma: true }) as Raw;

/**
 * `upstream` with the instance's own values from `mine`: the Worker name, routes, resource names
 * and ids, and the values of the vars upstream still has.
 */
export function carryInstance(mine: string, upstream: string): string {
  const own = read(mine);
  const theirs = read(upstream);
  let text = upstream;
  const set = (path: (string | number)[], value: unknown) => {
    if (value === undefined) return;
    text = applyEdits(
      text,
      modify(text, path, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }),
    );
  };
  set(['name'], own.name);
  set(['account_id'], own.account_id);
  // A custom domain the deployer added stays.
  set(['routes'], own.routes);
  set(['workers_dev'], own.workers_dev);
  theirs.d1_databases?.forEach((d, i) => {
    const o = own.d1_databases?.find((x) => x.binding === d.binding);
    set(['d1_databases', i, 'database_name'], o?.database_name);
    set(['d1_databases', i, 'database_id'], o?.database_id);
  });
  theirs.r2_buckets?.forEach((b, i) => {
    const o = own.r2_buckets?.find((x) => x.binding === b.binding);
    set(['r2_buckets', i, 'bucket_name'], o?.bucket_name);
  });
  for (const key of Object.keys(theirs.vars ?? {})) set(['vars', key], own.vars?.[key]);
  return text;
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function main(ref: string): void {
  if (spawnSync('git', ['merge-base', '--is-ancestor', ref, 'HEAD']).status === 0) {
    console.log('Already up to date.');
    return;
  }
  const head = git('rev-parse', 'HEAD');
  const mine = readFileSync(CONFIG, 'utf8');
  // The button's copy starts as a new history holding upstream's files: on its first sync every
  // file upstream changed since then differs on "both sides", so upstream's version is taken.
  const first = spawnSync('git', ['merge-base', 'HEAD', ref]).status !== 0;
  spawnSync(
    'git',
    [
      'merge',
      '--no-commit',
      '--no-ff',
      ...(first ? ['--allow-unrelated-histories', '-X', 'theirs'] : []),
      ref,
    ],
    { stdio: 'inherit' },
  );
  const conflicts = git('diff', '--name-only', '--diff-filter=U')
    .split('\n')
    .filter((f) => f && f !== CONFIG && !f.startsWith(`${WORKFLOWS}/`));
  if (conflicts.length > 0) {
    git('merge', '--abort');
    console.error(
      `Upstream changed what this copy changed too; merge by hand:\n  ${conflicts.join('\n  ')}`,
    );
    process.exit(1);
  }
  // git() trims its output; the file keeps its final newline.
  writeFileSync(CONFIG, `${carryInstance(mine, git('show', `${ref}:${CONFIG}`))}\n`);
  git('restore', `--source=${head}`, '--staged', '--worktree', '--', WORKFLOWS);
  git('add', '-A');
  git(
    'commit',
    '--no-verify',
    '-m',
    `Sync with upstream Openlive (${git('rev-parse', '--short', ref)})`,
  );
  console.log(`Merged ${ref} into ${git('rev-parse', '--abbrev-ref', 'HEAD')}.`);
}

if (import.meta.main) main(process.argv[2] ?? 'FETCH_HEAD');
