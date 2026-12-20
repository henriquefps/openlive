// SPDX-License-Identifier: AGPL-3.0-only
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

// 0017_stream_liveness (docs/adr/0056): existing stream_starts rows are seen at their start, and
// those started over a day before the migration are ended, so they never count as live.
describe('0017_stream_liveness', () => {
  it('ends the old rows, keeps the recent ones open, and indexes the open ones', async () => {
    await applyD1Migrations(
      env.DB,
      env.TEST_MIGRATIONS.filter((m) => m.name < '0017'),
    );
    const now = Date.now();
    const old = now - 2 * 86_400_000;
    const recent = now - 60_000;
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?)').bind(
        'u1',
        'Ana',
        now,
      ),
      env.DB.prepare(
        'INSERT INTO spaces (id, name, slug, owner_id, created_at) VALUES (?, ?, ?, ?, ?)',
      ).bind('s1', 'Friends', 'friends', 'u1', now),
      env.DB.prepare(
        'INSERT INTO rooms (id, space_id, kind, name, slug, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind('r1', 's1', 'fixed', 'Lobby', 'lobby', now),
      ...[
        ['st_old', old],
        ['st_recent', recent],
      ].map(([id, at]) =>
        env.DB.prepare(
          `INSERT INTO stream_starts (stream_id, space_id, room_id, user_id, started_at)
           VALUES (?, 's1', 'r1', 'u1', ?)`,
        ).bind(id, at),
      ),
    ]);

    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    const { results } = await env.DB.prepare(
      'SELECT stream_id, seen_at, ended_at FROM stream_starts ORDER BY stream_id',
    ).all();
    expect(results).toEqual([
      { stream_id: 'st_old', seen_at: old, ended_at: old },
      { stream_id: 'st_recent', seen_at: recent, ended_at: null },
    ]);
    const plan = await env.DB.prepare(
      'EXPLAIN QUERY PLAN SELECT COUNT(*) FROM stream_starts WHERE ended_at IS NULL AND seen_at >= ?',
    )
      .bind(now)
      .all<{ detail: string }>();
    expect(plan.results.map((r) => r.detail).join(' ')).toContain('stream_starts_open_idx');
  });
});
