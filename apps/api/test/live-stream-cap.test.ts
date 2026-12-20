// SPDX-License-Identifier: AGPL-3.0-only
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Json } from './api-helpers';
import { FakeSfu, offer } from './fake-sfu';
import { Client, newRoom, roomStub, seed, SPACE_ID, USERS } from './room-helpers';
import { DEV_DEVICE_HEADER, DEV_USER_HEADER } from '../src/room/identity';
import { BUDGET_KEY } from '../src/db/platform';
import { STREAM_LIVENESS_MS } from '../src/usage/live-streams';
import { ROOM_TICK_MS } from '../src/do/room';

// The instance-wide cap on concurrent live streams (PLANO 15 brake 11, docs/adr/0056): counted
// from stream_starts, refused with 409 instance_stream_limit_reached, never ending a live stream.

beforeAll(seed);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM stream_starts'),
    env.DB.prepare('DELETE FROM platform_settings'),
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function rest(
  method: string,
  path: string,
  who: { user: string; device?: string },
  body?: unknown,
): Promise<{ status: number; body: Json }> {
  const headers: Record<string, string> = { [DEV_USER_HEADER]: who.user };
  if (who.device) headers[DEV_DEVICE_HEADER] = who.device;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await exports.default.fetch(`http://localhost/api${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const TRACKS = [
  { mid: '0', trackName: 'video', kind: 'video', rids: ['f', 'h', 'q'] },
  { mid: '1', trackName: 'audio', kind: 'audio' },
] as const;
const PUBLISH = { sessionDescription: offer, tracks: TRACKS, preset: 'game', maxBitrateKbps: 9000 };
const PC1 = { user: USERS.member1.id, device: 'd_pc1' };
const PC2 = { user: USERS.member2.id, device: 'd_pc2' };
const PC3 = { user: USERS.owner.id, device: 'd_o' };

async function setCap(maxLiveStreams: number | null) {
  await env.DB.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, NULL, 0)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
  )
    .bind(BUDGET_KEY, JSON.stringify({ maxLiveStreams }))
    .run();
}

/** A helper publishes and announces in `roomId`; its row in stream_starts is written. */
async function liveStream(roomId: string, who: { user: string; device: string }) {
  const pub = await rest('POST', `/rtc/rooms/${roomId}/publish`, who, PUBLISH);
  expect(pub.status).toBe(201);
  const { client: helper } = await Client.join(roomId, who.user, {
    client: 'helper',
    deviceId: who.device,
  });
  const started = await helper.request('stream.announce', {
    sfuSessionId: pub.body.sfuSessionId,
    source: { kind: 'screen', label: 'Screen 1' },
    preset: 'game',
    hasAudio: true,
    tracks: [
      { name: 'video', kind: 'video', rids: ['f', 'h', 'q'] },
      { name: 'audio', kind: 'audio' },
    ],
  });
  if (started.type !== 'stream.started') throw new Error(JSON.stringify(started));
  const streamId = started.payload.stream.streamId as string;
  await vi.waitFor(async () => expect(await row(streamId)).not.toBeNull());
  return { helper, streamId, sfuSessionId: pub.body.sfuSessionId as string };
}

const row = (streamId: string) =>
  env.DB.prepare('SELECT started_at, seen_at, ended_at FROM stream_starts WHERE stream_id = ?')
    .bind(streamId)
    .first<{ started_at: number; seen_at: number | null; ended_at: number | null }>();

/** A stream_starts row of a stream some other room holds, seen `ago` ms ago and not ended. */
async function otherRow(id: string, ago: number) {
  const roomId = await newRoom();
  const at = Date.now() - ago;
  await env.DB.prepare(
    `INSERT INTO stream_starts (stream_id, space_id, room_id, user_id, started_at, seen_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, SPACE_ID, roomId, USERS.admin.id, at, at)
    .run();
}

const publish = async (who: { user: string; device: string }) =>
  rest('POST', `/rtc/rooms/${await newRoom()}/publish`, who, PUBLISH);

describe('live stream cap', () => {
  it('lasts longer than a missed room tick', () => {
    expect(STREAM_LIVENESS_MS).toBeGreaterThanOrEqual(2 * ROOM_TICK_MS);
  });

  it('refuses a go-live at the cap, keeps the live stream, and frees the place when it ends', async () => {
    new FakeSfu().install();
    await setCap(1);
    const roomId = await newRoom();
    const { helper, streamId, sfuSessionId } = await liveStream(roomId, PC1);
    expect(await publish(PC2)).toEqual({
      status: 409,
      body: { code: 'instance_stream_limit_reached', limit: 1 },
    });
    // The meter flush refreshes the live stream's row and never ends it.
    const before = await row(streamId);
    await new Promise((r) => setTimeout(r, 5));
    await roomStub(roomId).flushUsage();
    const after = await row(streamId);
    expect(after?.ended_at).toBeNull();
    expect(after?.seen_at).toBeGreaterThan(before?.seen_at ?? Infinity);
    expect(await helper.drain('stream.stop')).toEqual([]);
    // It ends: the event's flush marks the row, and the next go-live passes.
    const end = await rest('POST', `/rtc/rooms/${roomId}/unpublish`, PC1, { sfuSessionId });
    expect(end.status).toBe(204);
    await vi.waitFor(async () => expect((await row(streamId))?.ended_at).not.toBeNull());
    expect((await publish(PC2)).status).toBe(201);
  });

  it('does not count a row its room stopped refreshing (a stream that ended without a clean stop)', async () => {
    new FakeSfu().install();
    await setCap(1);
    await otherRow('st_stale', STREAM_LIVENESS_MS + 60_000);
    expect((await publish(PC1)).status).toBe(201);
    await otherRow('st_fresh', 60_000);
    expect(await publish(PC2)).toMatchObject({
      status: 409,
      body: { code: 'instance_stream_limit_reached', limit: 1 },
    });
  });

  it('counts nothing and refreshes nothing while the cap is off (the default)', async () => {
    new FakeSfu().install();
    await otherRow('st_a', 0);
    await otherRow('st_b', 0);
    const roomId = await newRoom();
    const { streamId, sfuSessionId } = await liveStream(roomId, PC1);
    const before = await row(streamId);
    await new Promise((r) => setTimeout(r, 5));
    await roomStub(roomId).flushUsage();
    expect(await row(streamId)).toEqual(before);
    // The end is still marked, once.
    await rest('POST', `/rtc/rooms/${roomId}/unpublish`, PC1, { sfuSessionId });
    await vi.waitFor(async () => expect((await row(streamId))?.ended_at).not.toBeNull());
    expect((await publish(PC2)).status).toBe(201);
  });

  it('never ends live streams when the cap is set below them', async () => {
    new FakeSfu().install();
    const a = await newRoom();
    const b = await newRoom();
    const one = await liveStream(a, PC1);
    const two = await liveStream(b, PC2);
    await setCap(1);
    await roomStub(a).flushUsage();
    await roomStub(b).flushUsage();
    expect(await one.helper.drain('stream.stop')).toEqual([]);
    expect(await two.helper.drain('stream.stop')).toEqual([]);
    expect((await row(one.streamId))?.ended_at).toBeNull();
    expect((await row(two.streamId))?.ended_at).toBeNull();
    expect(await publish(PC3)).toMatchObject({
      status: 409,
      body: { code: 'instance_stream_limit_reached', limit: 1 },
    });
  });
});
