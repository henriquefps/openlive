// SPDX-License-Identifier: AGPL-3.0-only
// Leak check over the committed files: personal data, ids of the real instance, secrets.
//
//   pnpm leak-check                  the tracked files as they are on disk (`git ls-files`)
//   pnpm leak-check -- <commit>...   the tree of each commit (the pre-push hook passes the new ones)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { extractInstanceValues, leakCheck, type Hit } from './rules.ts';

const git = (args: string[], input?: string) =>
  execFileSync('git', args, { cwd: repo, input, maxBuffer: 1 << 30 });
const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const commits = process.argv.slice(2).filter((a) => a !== '--');

const isBinary = (raw: Buffer) => raw.subarray(0, 8000).includes(0);
const decode = (raw: Buffer) => (isBinary(raw) ? raw : raw.toString('utf8'));
const instance = instanceValues();

const hits: Hit[] = [];
if (commits.length === 0) {
  const files = new Map<string, string | Buffer>();
  for (const path of git(['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean)) {
    const full = join(repo, path);
    // A deletion not yet committed, or a submodule.
    if (!existsSync(full) || !statSync(full).isFile()) continue;
    files.set(path, decode(readFileSync(full)));
  }
  hits.push(...leakCheck({ files, instanceValues: instance }));
  console.log(`Leak check: ${files.size} tracked files.`);
} else {
  // Each commit's tree, scanning each (path, blob) pair once across all of them.
  const seen = new Set<string>();
  for (const commit of commits) {
    const tree = git(['ls-tree', '-r', '-z', '--full-tree', commit])
      .toString('utf8')
      .split('\0')
      .filter(Boolean)
      .map((entry) => {
        const [meta = '', path = ''] = entry.split('\t');
        const [, type, sha = ''] = meta.split(' ');
        return { path, type, sha };
      })
      .filter((e) => e.type === 'blob');
    const blobs = readBlobs(tree.map((e) => e.sha));
    const files = new Map(tree.map((e) => [e.path, decode(blobs.get(e.sha) ?? Buffer.alloc(0))]));
    for (const hit of leakCheck({ files, instanceValues: instance })) {
      const sha = tree.find((e) => e.path === hit.file)?.sha;
      const key = `${hit.file}\0${sha}\0${hit.line}\0${hit.rule}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ ...hit, file: `${commit.slice(0, 12)}:${hit.file}` });
    }
  }
  console.log(`Leak check: ${commits.length} commit(s).`);
}

if (hits.length > 0) {
  console.error(`Leak check FAILED: ${hits.length} hit(s)`);
  for (const h of hits) console.error(`  ${h.file}${h.line > 0 ? `:${h.line}` : ''}  ${h.rule}`);
  process.exit(1);
}
console.log('Leak check passed.');

/** Reads blobs in one `git cat-file --batch`. */
function readBlobs(shas: readonly string[]): Map<string, Buffer> {
  const unique = [...new Set(shas)];
  const out = git(['cat-file', '--batch'], unique.join('\n') + '\n');
  const blobs = new Map<string, Buffer>();
  let at = 0;
  for (const sha of unique) {
    const header = out.subarray(at, out.indexOf(10, at)).toString('utf8');
    const size = Number(header.split(' ')[2]);
    const start = at + header.length + 1;
    blobs.set(sha, out.subarray(start, start + size));
    at = start + size + 1;
  }
  return blobs;
}

/** Real ids from the git-ignored instance files of this checkout and of the main one. */
function instanceValues(): string[] {
  const roots = new Set([repo]);
  try {
    const common = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      {
        cwd: repo,
        encoding: 'utf8',
      },
    ).trim();
    roots.add(dirname(common));
  } catch {
    // Not fatal: only the generic checks run.
  }
  const texts: string[] = [];
  for (const r of roots) {
    const dir = join(r, 'apps/api');
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (/^\.instance\..*\.json$/.test(name) || /^wrangler\..*\.generated\.jsonc$/.test(name)) {
        texts.push(readFileSync(join(dir, name), 'utf8'));
      }
    }
  }
  return extractInstanceValues(texts);
}
