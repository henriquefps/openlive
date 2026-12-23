// SPDX-License-Identifier: AGPL-3.0-only
import type { PayloadOf } from '@openlive/protocol';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addMember, call, fixedRoom, migrate, newUser, type World, world } from './api-helpers';
import { Client, roomStub } from './room-helpers';
import { DEV_USER_HEADER } from '../src/room/identity';
import { UsageCounter } from './write-counter';

// Who can be mentioned in a room's chat (docs/PROTOCOL.md 7.6, ADR 0068): everyone who may enter
// it, whether or not they ever did, and nobody else.

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());

const TEXT = { capabilities: { stream: true, voice: false, camera: false, text: true } };
const textRoom = (w: World, visibility: 'space' | 'restricted' = 'space') =>
  fixedRoom(w, { visibility, settings: TEXT });

const rename = (userId: string, name: string) =>
  env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(name, userId).run();

async function named(w: World, name: string) {
  const id = await newUser('extra');
  await rename(id, name);
  await addMember(w.spaceId, id, 'member');
  return id;
}

async function offered(client: Client, query = '') {
  const reply = await client.request('chat.people', { query });
  if (reply.type !== 'chat.peopleFound') throw new Error(JSON.stringify(reply));
  return reply.payload.people;
}
const ids = (people: { userId: string }[]) => people.map((p) => p.userId).sort();

async function post(client: Client, text: string, mentions?: string[]) {
  const payload: PayloadOf<'chat.send'> = { text, clientId: 'c', ...(mentions && { mentions }) };
  const reply = await client.request('chat.send', payload);
  if (reply.type !== 'chat.message') throw new Error(JSON.stringify(reply));
  return reply.payload.message;
}

describe('the people offered', () => {
  it('are all who may enter, present ones first, never yourself nor an outsider', async () => {
    const w = await world();
    const roomId = await textRoom(w);
    const { client } = await Client.join(roomId, w.member);
    await Client.join(roomId, w.member2);
    const people = await offered(client);
    expect(ids(people)).toEqual([w.owner, w.admin, w.member2, w.guest].sort());
    expect(people.map((p) => p.present)).toEqual([true, false, false, false]);
  });

  it('are found by any part of their names, without accents', async () => {
    const w = await world();
    const joao = await named(w, 'João Teles');
    const { client } = await Client.join(await textRoom(w), w.member);
    for (const query of ['joao', 'JOÃO t', 'tel']) {
      expect(ids(await offered(client, query)), query).toEqual([joao]);
    }
    expect(await offered(client, 'zeles')).toEqual([]);
  });

  it('in a restricted room are its managers and the people given access', async () => {
    const w = await world();
    const roomId = await textRoom(w, 'restricted');
    const { client } = await Client.join(roomId, w.owner);
    expect(ids(await offered(client))).toEqual([w.admin]);
    const grant = { canView: true };
    expect((await call('PUT', `/rooms/${roomId}/access/${w.member}`, w.owner, grant)).status).toBe(
      200,
    );
    expect(ids(await offered(client))).toEqual([w.admin, w.member].sort());
    const taken = await call('DELETE', `/rooms/${roomId}/access/${w.member}`, w.owner);
    expect(taken.status).toBeLessThan(300);
    expect(ids(await offered(client))).toEqual([w.admin]);
    expect((await post(client, 'hey @Name member')).mentions).toEqual([]);
  });

  it('to someone let into this room alone are only the ones the room knows', async () => {
    const w = await world();
    const roomId = await textRoom(w);
    await env.DB.prepare(
      'INSERT INTO room_access (room_id, user_id, can_view, can_stream, granted_at) VALUES (?, ?, 1, 0, 1)',
    )
      .bind(roomId, w.outsider)
      .run();
    const { client: guest } = await Client.join(roomId, w.outsider);
    await Client.join(roomId, w.member);
    expect(ids(await offered(guest))).toEqual([w.member]);
    expect((await post(guest, '@Name member and @Name admin')).mentions).toEqual([w.member]);
    // The space's people can mention them.
    const { client: owner } = await Client.join(roomId, w.owner);
    expect(ids(await offered(owner, 'name outsider'))).toEqual([w.outsider]);
  });
});

describe('a mention', () => {
  it('of someone who never opened the room counts, tells them, and carries their name', async () => {
    const w = await world();
    const roomId = await textRoom(w);
    const { client } = await Client.join(roomId, w.member);
    const { client: other } = await Client.join(roomId, w.owner);
    const hub = Client.adopt(
      await exports.default.fetch('http://localhost/ws/hub', {
        headers: { Upgrade: 'websocket', [DEV_USER_HEADER]: w.member2 },
      }),
    );
    const hello = {
      protocol: { major: 1, minor: 28 },
      client: 'web',
      clientVersion: '0.0.0',
    } as const;
    await hub.request('hello', { ...hello, tabId: 't_hub' });
    const message = await post(client, 'hey @name MEMBER2!');
    const names = [{ userId: w.member2, displayName: 'Name member2' }];
    expect(message).toMatchObject({ mentions: [w.member2], mentionNames: names });
    expect((await other.take('chat.message')).payload.message).toEqual(message);
    expect((await hub.take('notice')).payload).toEqual({
      event: 'chat_mention',
      roomId,
      userId: w.member,
    });
    const page = await other.request('chat.history', {});
    expect(page).toMatchObject({ payload: { messages: [{ mentionNames: names }] } });
    hub.close();
  });

  it('stops for a removed member, and old messages keep theirs', async () => {
    const w = await world();
    const roomId = await textRoom(w);
    const { client } = await Client.join(roomId, w.owner);
    expect((await post(client, '@Name member hi')).mentions).toEqual([w.member]);
    expect((await call('DELETE', `/spaces/${w.spaceId}/members/${w.member}`, w.owner)).status).toBe(
      204,
    );
    expect(ids(await offered(client))).not.toContain(w.member);
    expect((await post(client, '@Name member hi', [w.member])).mentions).toEqual([]);
    const page = await client.request('chat.history', {});
    if (page.type !== 'chat.page') throw new Error(page.type);
    expect(page.payload.messages.map((m) => m.mentions)).toEqual([[w.member], []]);
  });

  it('of someone who lost access without the room hearing of it does not count', async () => {
    const w = await world();
    const { client } = await Client.join(await textRoom(w), w.owner);
    await offered(client);
    await env.DB.prepare('DELETE FROM space_members WHERE user_id = ?').bind(w.member).run();
    expect((await post(client, '@Name member', [w.member])).mentions).toEqual([]);
  });

  it('of a shared name is the one picked; written by hand it is nobody', async () => {
    const w = await world();
    const [a, b] = [await named(w, 'Ana'), await named(w, 'Ana')];
    const { client } = await Client.join(await textRoom(w), w.member);
    expect(ids(await offered(client, 'ana'))).toEqual([a, b].sort());
    expect((await post(client, '@Ana', [b])).mentions).toEqual([b]);
    // Known to the room now, b is the only @Ana it has seen: as before this rule.
    expect((await post(client, '@ana')).mentions).toEqual([b]);
    expect((await post(client, '@Ana', [a])).mentions).toEqual([a]);
    const unsure = await post(client, '@ana');
    expect(unsure.mentions).toEqual([]);
    // An edit keeps whom the message meant.
    const meant = await post(client, '@Ana', [a]);
    const edited = await client.request('chat.edit', { messageId: meant.id, text: '@Ana?' });
    expect(edited).toMatchObject({ payload: { mentions: [a] } });
  });

  it('does not let a later message pass it', async () => {
    const w = await world();
    const { client } = await Client.join(await textRoom(w), w.member);
    const first = client.request('chat.send', { text: '@Name owner', clientId: 'a' });
    const second = client.request('chat.send', { text: 'second', clientId: 'b' });
    await Promise.all([first, second]);
    const page = await client.request('chat.history', {});
    if (page.type !== 'chat.page') throw new Error(page.type);
    expect(page.payload.messages.map((m) => m.text)).toEqual(['@Name owner', 'second']);
  });
});

describe('what it costs (ADR 0044, 0068)', () => {
  it('reads the people of a large space once, and nothing without an @', async () => {
    const w = await world();
    const size = 300;
    await env.DB.batch(
      Array.from({ length: size }, (_, i) => [
        env.DB.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 1)').bind(
          `u_big_${i}`,
          `Person ${i} of many`,
        ),
        env.DB.prepare(
          "INSERT INTO space_members (space_id, user_id, role, joined_at) VALUES (?, ?, 'member', 1)",
        ).bind(w.spaceId, `u_big_${i}`),
      ]).flat(),
    );
    const roomId = await textRoom(w);
    const { client } = await Client.join(roomId, w.member);
    const { client: listener } = await Client.join(roomId, w.owner);
    await post(client, 'the first message writes the author in D1');
    await listener.take('chat.message');
    const counter = new UsageCounter().install();
    await counter.attach(roomStub(roomId), 'RoomDO');
    const cost = async (text: string) => {
      const before = counter.totals();
      await post(client, text);
      // Mentions also look for the person's phones and browsers after the message went out.
      await new Promise((r) => setTimeout(r, 100));
      const after = counter.totals();
      return {
        d1Read: after.d1RowsRead - before.d1RowsRead,
        doWritten: after.doRowsWritten - before.doRowsWritten,
      };
    };
    const plain = await cost('no one here, not even mail@example.com');
    const first = await cost('@Person 7 of many');
    const again = await cost('@Person 7 of many');
    const plainAgain = await cost('nobody');
    expect(plain.d1Read).toBe(0);
    expect(plainAgain).toEqual(plain);
    expect(first.d1Read).toBeLessThanOrEqual(5 * size);
    expect(again.d1Read).toBeLessThanOrEqual(40);
    // The name of someone new to the room is written once, never per message.
    expect(first.doWritten - plain.doWritten).toBeLessThanOrEqual(2);
    expect(again.doWritten).toBe(plain.doWritten);
  });
});
