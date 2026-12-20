// SPDX-License-Identifier: AGPL-3.0-only
// The planted leaks are built from pieces so this file passes the check it tests.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { extractInstanceValues, leakCheck } from '../src/rules.ts';

const check = (files: Record<string, string>, instanceValues: string[] = []) =>
  leakCheck({ files: new Map(Object.entries(files)), instanceValues }).map(
    (h) => `${h.file}:${h.line} ${h.rule}`,
  );

const DOMAIN = ['hfps', 'dev'].join('.');
const REVERSE = ['dev', 'hfps', ''].join('.');
const HEX = (n: number) => '0123456789abcdef'.repeat(4).slice(0, n);

test('allows the app ids, the public contact and example addresses, flags the domain', () => {
  assert.deepEqual(check({ 'a.md': `id ${REVERSE}OpenliveHelper, login@example.com` }), []);
  assert.deepEqual(check({ 'app.json': `"package": "${REVERSE}openlive",` }), []);
  assert.deepEqual(check({ 'a.go': `name := "${REVERSE}openlive.KWinScript"` }), []);
  assert.deepEqual(check({ 'a.md': `contact@${DOMAIN}` }), []);
  assert.equal(check({ 'a.ts': `id ${REVERSE}other` }).length, 1);
  assert.equal(check({ 'a.ts': `id ${REVERSE}openlivex` }).length, 1);
  assert.deepEqual(check({ 'a.md': `ok\nhttps://openlive.${DOMAIN}` }), [
    'a.md:2 personal domain of the maintainer',
  ]);
  assert.deepEqual(check({ 'a.md': 'me@' + 'hotmail.com' }), [
    'a.md:1 personal e-mail provider',
    'a.md:1 e-mail address that is not on the allowlist',
  ]);
});

test('flags machine names, tailnet addresses and home paths', () => {
  assert.equal(check({ 'a.ts': '// tested on Cach' + 'yOS' }).length, 1);
  assert.equal(check({ 'a.md': 'synced to the cach' + 'y and the Mac' }).length, 1);
  assert.equal(check({ 'a.ts': 'ssh mac-mini' + '-de-someone' }).length, 1);
  assert.equal(check({ 'a.ts': 'host 100.101' + '.2.3 and x.tail1.ts' + '.net' }).length, 1);
  assert.equal(check({ 'a.ts': 'cd /home/' + 'alice/openlive' }).length, 1);
  assert.deepEqual(check({ 'a.ts': 'cd /home/me/openlive' }), []);
});

test('plans and ADRs may be cited', () => {
  assert.deepEqual(check({ 'a.ts': '// see (PLANO 6.4) and (ADR 0028), Phase 0' }), []);
});

test('flags secrets, real-looking ids and the real instance values without printing them', () => {
  assert.equal(check({ 'a.ts': 'const k = "ghp_' + 'a'.repeat(36) + '"' }).length, 1);
  const uuid = [HEX(8), HEX(4), '4391', '8c6a', HEX(12)].join('-');
  assert.equal(check({ 'a.ts': `id ${uuid}` }).length, 1);
  assert.deepEqual(check({ 'a.ts': 'id 00000000-0000-0000-0000-000000000001' }), []);
  const hits = check({ 'a.ts': 'x = ABCDEF012345' }, ['abcdef012345']);
  assert.deepEqual(hits, ['a.ts:1 value of the real instance (#1)']);
  assert.equal(check({ 'a.ts': 'acct ' + 'f'.repeat(31) + '1' }).length, 1);
});

test('flags secret files and local agent notes', () => {
  assert.deepEqual(
    check({
      'apps/api/.secrets.production': 'x',
      'apps/api/.secrets.example': 'x',
      '.dev.vars.example': '',
    }),
    ['apps/api/.secrets.production:0 secrets file'],
  );
  assert.deepEqual(check({ 'a/.instance.prod.json': '{}' }), [
    'a/.instance.prod.json:0 instance file',
  ]);
  assert.deepEqual(check({ 'CLAUDE.local.md': '' }), ['CLAUDE.local.md:0 local agent notes']);
});

test('reads ids of the real instance from its files', () => {
  const account = HEX(32);
  const database = [HEX(8), '4a5b', '4c6d', '8e7f', HEX(12)].join('-');
  const json = `{ "account_id": "${account}", "d1": { "database_id": "${database}", "name": "openlive" } }`;
  assert.deepEqual(extractInstanceValues([json]).sort(), [account, database].sort());
});

test('the command fails on a commit with a planted leak and passes on a clean one', () => {
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const git = (args: string[], input?: string) =>
    execFileSync('git', args, { input, env, encoding: 'utf8' }).trim();
  // A commit with one file, never on a branch: git gc removes it later.
  const commit = (text: string) => {
    const blob = git(['hash-object', '-w', '--stdin'], text);
    const tree = git(['mktree'], `100644 blob ${blob}\tplanted.md\n`);
    return git(['commit-tree', tree, '-m', 'leak check test']);
  };
  const status = (rev: string) => {
    try {
      execFileSync('node', ['scripts/leak-check/src/main.ts', rev], { stdio: 'pipe' });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };
  assert.equal(status(commit(`see https://openlive.${DOMAIN}\n`)), 1);
  assert.equal(status(commit('see https://openlive.example.com\n')), 0);
});
