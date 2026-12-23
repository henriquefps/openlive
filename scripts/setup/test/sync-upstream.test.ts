// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'jsonc-parser';
import { describe, expect, it } from 'vitest';
import { carryInstance } from '../src/sync-upstream.ts';

// The upstream sync of a Deploy to Cloudflare copy (ADR 0058), on throwaway git repositories.

const SCRIPT = join(import.meta.dirname, '..', 'src', 'sync-upstream.ts');

const config = (name: string, id: string, extra = '') => `{
  // comment kept
  "name": "${name}",
  "d1_databases": [{ "binding": "DB", "database_name": "${name}", "database_id": "${id}" }],
  "r2_buckets": [{ "binding": "THUMBNAILS", "bucket_name": "${name}-thumbnails" }],
  "vars": { "HELPER_RELEASE_REPO": "henriquefps/openlive"${extra} },
}
`;
const UPSTREAM = config('my-openlive', '00000000-0000-0000-0000-000000000000');
const MINE = config('team-live', '11111111-2222-3333-4444-555555555555');

function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'openlive-sync-'));
  const run = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  run('init', '-q', '-b', 'main');
  run('config', 'user.email', 'test@example.com');
  run('config', 'user.name', 'Test');
  write(dir, files);
  run('add', '-A');
  run('commit', '-q', '-m', 'initial');
  return dir;
}
function write(dir: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
const sync = (dir: string, ref: string) =>
  spawnSync(process.execPath, [SCRIPT, ref], { cwd: dir, encoding: 'utf8' });

describe('carryInstance', () => {
  it("keeps upstream's config with the copy's names, ids and var values", () => {
    const upstream = config('my-openlive', '0', ', "NEW": "x"');
    const out = carryInstance(MINE, upstream);
    expect(out).toContain('// comment kept');
    expect(parse(out, [], { allowTrailingComma: true })).toEqual(
      parse(config('team-live', '11111111-2222-3333-4444-555555555555', ', "NEW": "x"'), [], {
        allowTrailingComma: true,
      }),
    );
  });
});

describe('sync-upstream', () => {
  function setup() {
    const upstream = repo({
      'wrangler.jsonc': UPSTREAM,
      'app.txt': 'v1\n',
      '.github/workflows/ci.yml': 'v1\n',
    });
    // The button's copy: the same files in a new history, with its own Worker in the config.
    const copy = repo({
      'wrangler.jsonc': MINE,
      'app.txt': 'v1\n',
      '.github/workflows/ci.yml': 'v1\n',
    });
    write(upstream, {
      'app.txt': 'v2\n',
      '.github/workflows/ci.yml': 'v2\n',
      '.github/workflows/new.yml': 'x\n',
      'wrangler.jsonc': config(
        'my-openlive',
        '00000000-0000-0000-0000-000000000000',
        ', "NEW": "x"',
      ),
    });
    git(upstream, 'add', '-A');
    git(upstream, 'commit', '-q', '-m', 'v2');
    git(copy, 'fetch', '-q', upstream, 'main');
    return { upstream, copy };
  }

  it('merges upstream, keeps the instance config and the workflows, then is idempotent', () => {
    const { upstream, copy } = setup();
    const first = sync(copy, 'FETCH_HEAD');
    expect(first.status, first.stderr).toBe(0);
    expect(readFileSync(join(copy, 'app.txt'), 'utf8')).toBe('v2\n');
    expect(readFileSync(join(copy, '.github/workflows/ci.yml'), 'utf8')).toBe('v1\n');
    expect(git(copy, 'ls-files', '.github/workflows')).toBe('.github/workflows/ci.yml');
    const text = readFileSync(join(copy, 'wrangler.jsonc'), 'utf8');
    expect(text).toMatch(/\}\n$/);
    const cfg = parse(text, [], { allowTrailingComma: true });
    expect(cfg.name).toBe('team-live');
    expect(cfg.d1_databases[0].database_id).toBe('11111111-2222-3333-4444-555555555555');
    expect(cfg.vars.NEW).toBe('x');
    expect(git(copy, 'status', '--porcelain')).toBe('');
    expect(git(copy, 'rev-list', '--parents', '-n1', 'HEAD').split(' ')).toHaveLength(3);

    expect(sync(copy, 'FETCH_HEAD').stdout).toMatch(/Already up to date/);

    // A later upstream change merges as a normal three-way merge.
    write(upstream, { 'app.txt': 'v3\n' });
    git(upstream, 'commit', '-q', '-am', 'v3');
    git(copy, 'fetch', '-q', upstream, 'main');
    expect(sync(copy, 'FETCH_HEAD').status).toBe(0);
    expect(readFileSync(join(copy, 'app.txt'), 'utf8')).toBe('v3\n');
  });

  it('stops with nothing committed when a change of the copy conflicts, after the first sync', () => {
    const { upstream, copy } = setup();
    expect(sync(copy, 'FETCH_HEAD').status).toBe(0);
    write(copy, { 'app.txt': 'mine\n' });
    git(copy, 'commit', '-q', '-am', 'mine');
    write(upstream, { 'app.txt': 'theirs\n' });
    git(upstream, 'commit', '-q', '-am', 'theirs');
    git(copy, 'fetch', '-q', upstream, 'main');
    const head = git(copy, 'rev-parse', 'HEAD');
    const res = sync(copy, 'FETCH_HEAD');
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/app\.txt/);
    expect(git(copy, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(copy, 'status', '--porcelain')).toBe('');
  });
});
