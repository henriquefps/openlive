// SPDX-License-Identifier: AGPL-3.0-only
import { env, exports } from 'cloudflare:workers';
import { createExecutionContext } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { base64url, pkceChallenge } from '../src/auth/crypto';
import { createSession, SESSION_TTL_MS } from '../src/auth/session';
import { forgetStoredCredentials } from '../src/credentials/store';
import { forgetAccessToken, GOOGLE_TOKEN_URL } from '../src/push/fcm';
import { PUSH_BATCH } from '../src/push/notify';
import { encrypt } from '../src/push/web';
import { DEV_DEVICE_HEADER, DEV_USER_HEADER } from '../src/room/identity';
import { call, type Json } from './api-helpers';
import { FakeSfu, offer } from './fake-sfu';
import { Client, newRoom, seed, SPACE_ID, USERS } from './room-helpers';

// Push notifications (ADR 0063, docs/PROTOCOL.md 11.8) through the routes and the room's sockets,
// with Google and the browsers' push service replaced: who is told what, what Google sees, the words
// the phone reads after, and the encrypted words a browser gets (ADR 0066, 11.10).

beforeAll(seed);

const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const HOUR = 3_600_000;
const PUSH_SERVICE = 'https://push.example.com/';

interface Sent {
  token: string;
  data: Record<string, string>;
  body: string;
}
let sent: Sent[];
/** What reached the browsers' push service. */
let posted: { url: string; headers: Headers; body: Uint8Array }[];
/** Its answer for an address, when not 201. */
let pushService: Map<string, number>;
let google: { token: number; refuse: Map<string, { status: number; errorCode: string }> };

beforeEach(async () => {
  sent = [];
  posted = [];
  pushService = new Map();
  google = { token: 200, refuse: new Map() };
  forgetAccessToken();
  await env.DB.prepare('DELETE FROM push_devices').run();
  await env.DB.prepare('DELETE FROM push_browsers').run();
  new FakeSfu().install();
  // The SFU's fake answers what is not Google's.
  const sfu = vi.mocked(globalThis.fetch).getMockImplementation() as typeof fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === GOOGLE_TOKEN_URL) {
      return Response.json({ access_token: 'bearer', expires_in: 3600 }, { status: google.token });
    }
    if (url === 'https://fcm.googleapis.com/v1/projects/test-project/messages:send') {
      const body = String(init?.body);
      const { token, data } = JSON.parse(body).message;
      const refused = google.refuse.get(token);
      if (refused) {
        return Response.json(
          { error: { details: [{ errorCode: refused.errorCode }] } },
          { status: refused.status },
        );
      }
      sent.push({ token, data, body });
      return Response.json({ name: 'projects/test-project/messages/1' });
    }
    if (url.startsWith(PUSH_SERVICE)) {
      const status = pushService.get(url) ?? 201;
      if (status === 201) {
        const body = new Uint8Array(await new Response(init?.body).arrayBuffer());
        posted.push({ url, headers: new Headers(init?.headers), body });
      }
      return new Response(null, { status });
    }
    return sfu(input, init);
  });
});
afterEach(() => vi.restoreAllMocks());

async function api(method: string, path: string, bearer: string, body?: unknown) {
  const res = await exports.default.fetch(`http://localhost/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Json };
}

/** `userId` signs in to the app on a phone; the app token. */
async function signIn(userId: string): Promise<string> {
  const allowed = await call('POST', '/app/authorize', userId, {
    client: 'openlive-mobile',
    redirectUri: 'openlive://auth',
    codeChallenge: await pkceChallenge(VERIFIER),
    codeChallengeMethod: 'S256',
    state: 's',
    deviceName: 'Phone',
  });
  const code = new URL(allowed.body.redirectTo).searchParams.get('code');
  const res = await api('POST', '/app/token', '', {
    code,
    codeVerifier: VERIFIER,
    client: 'openlive-mobile',
    redirectUri: 'openlive://auth',
  });
  return res.body.token;
}

let phones = 0;
/** A signed-in phone with notifications on. */
async function phone(userId: string, choice: { mentions?: boolean; streams?: boolean } = {}) {
  const app = await signIn(userId);
  const token = `device-${++phones}`;
  const key = `olp_${String(phones).padStart(43, 'k')}`;
  const { firebase } = (await api('GET', '/push', app)).body;
  const device = { projectId: firebase.projectId, token, key, mentions: true, streams: true };
  const res = await api('PUT', '/push/device', app, { ...device, ...choice });
  expect(res.status).toBe(200);
  return { app, token, key, id: res.body.id as string };
}

/** The app's own socket to the room. */
async function appSocket(roomId: string, app: string): Promise<Client> {
  const { ticket } = (await api('POST', '/app/ws-ticket', app)).body;
  const client = Client.adopt(
    await exports.default.fetch(`http://localhost/ws/rooms/${roomId}?ticket=${ticket}`, {
      headers: { Upgrade: 'websocket' },
    }),
  );
  await client.request('hello', {
    protocol: { major: 1, minor: 27 },
    client: 'web',
    clientVersion: '0.0.0',
  });
  return client;
}

/** `author` writes `text`; everyone in `people` has been in the room before. */
async function write(roomId: string, author: string, text: string, people: string[]) {
  for (const user of people) (await Client.join(roomId, user)).client.close();
  const { client } = await Client.join(roomId, author);
  const reply = await client.request('chat.send', { text, clientId: 'c1' });
  if (reply.type !== 'chat.message') throw new Error(JSON.stringify(reply));
  client.close();
  return reply.payload.message.id;
}

async function goLive(roomId: string, userId: string): Promise<string> {
  const deviceId = `d_${userId}`;
  await env.DB.prepare(
    `INSERT OR IGNORE INTO devices (id, user_id, name, os, arch, token_hash, created_at)
     VALUES (?1, ?2, 'PC', 'linux', 'amd64', ?1, 1)`,
  )
    .bind(deviceId, userId)
    .run();
  const { client: helper } = await Client.join(roomId, userId, { client: 'helper', deviceId });
  const headers = {
    [DEV_USER_HEADER]: userId,
    [DEV_DEVICE_HEADER]: deviceId,
    'Content-Type': 'application/json',
  };
  const tracks = [{ mid: '0', trackName: 'video', kind: 'video', rids: ['f', 'h', 'q'] }];
  const res = await exports.default.fetch(`http://localhost/api/rtc/rooms/${roomId}/publish`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sessionDescription: offer,
      tracks,
      preset: 'game',
      maxBitrateKbps: 9000,
    }),
  });
  expect(res.status).toBe(201);
  const { sfuSessionId } = (await res.json()) as { sfuSessionId: string };
  const started = await helper.request('stream.announce', {
    sfuSessionId,
    source: { kind: 'screen', label: 'Secret window title' },
    preset: 'game',
    hasAudio: false,
    tracks: [{ name: 'video', kind: 'video', rids: ['f', 'h', 'q'] }],
  });
  if (started.type !== 'stream.started') throw new Error(JSON.stringify(started));
  return started.payload.stream.streamId;
}

const tokens = () => sent.map((s) => s.token).sort();
/** Waits for the first messages, then a moment more for any that should not come. */
async function settled(count: number) {
  await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(count), { timeout: 3_000 });
  await new Promise((r) => setTimeout(r, 150));
}
const quiet = () => settled(0);
const notice = (key: string, data: Record<string, string>) =>
  api('GET', `/push/notice?kind=${data.kind}&roomId=${data.room}&ref=${data.ref}`, key);

const textRoom = () => {
  const capabilities = { stream: true, voice: true, camera: true, text: true };
  return newRoom({ settings: { capabilities } });
};

describe('a mention', () => {
  it('reaches the phone of whoever is mentioned; Google sees ids, the phone reads the words', async () => {
    const roomId = await textRoom();
    const ana = await phone(USERS.member1.id);
    await phone(USERS.admin.id);
    const text = `private words for @Name ${USERS.member1.id}`;
    const ref = await write(roomId, USERS.member2.id, text, [USERS.member1.id]);
    await settled(1);
    expect(tokens()).toEqual([ana.token]);
    expect(sent[0]?.data).toEqual({
      device: ana.id,
      kind: 'mention',
      space: SPACE_ID,
      room: roomId,
      ref,
    });
    for (const words of ['private', 'Name', 'Room', 'Space']) {
      expect(sent[0]?.body).not.toContain(words);
    }
    expect((await notice(ana.key, sent[0]?.data ?? {})).body.notice).toEqual({
      kind: 'mention',
      userName: `Name ${USERS.member2.id}`,
      text,
      roomName: expect.stringContaining('Room'),
      spaceName: 'Space',
    });
  });

  it('is not sent with mentions off, nor while that phone shows the room', async () => {
    const roomId = await textRoom();
    await phone(USERS.member1.id, { mentions: false });
    const open = await phone(USERS.member1.id);
    const elsewhere = await phone(USERS.member1.id);
    const socket = await appSocket(roomId, open.app);
    socket.send('room.viewing', { viewing: true });
    const mention = `@Name ${USERS.member1.id}`;
    await write(roomId, USERS.member2.id, mention, [USERS.member1.id]);
    await settled(1);
    expect(tokens()).toEqual([elsewhere.token]);

    // The app went to the background: the socket is still there, the room is not on screen.
    sent = [];
    socket.send('room.viewing', { viewing: false });
    await write(roomId, USERS.member2.id, mention, []);
    await settled(2);
    expect(tokens()).toEqual([open.token, elsewhere.token].sort());
    socket.close();
  });

  it('has no words left for a deleted message, or for someone who lost the room', async () => {
    const roomId = await textRoom();
    const ana = await phone(USERS.member1.id);
    const mention = `@Name ${USERS.member1.id}`;
    const ref = await write(roomId, USERS.member2.id, mention, [USERS.member1.id]);
    await settled(1);
    const data = sent[0]?.data ?? {};
    await env.DB.prepare("UPDATE rooms SET visibility = 'restricted' WHERE id = ?")
      .bind(roomId)
      .run();
    expect((await notice(ana.key, data)).body).toEqual({ notice: null });
    await env.DB.prepare("UPDATE rooms SET visibility = 'space' WHERE id = ?").bind(roomId).run();
    const { client } = await Client.join(roomId, USERS.member2.id);
    await client.request('chat.delete', { messageId: ref });
    expect((await notice(ana.key, data)).body).toEqual({ notice: null });
  });
});

describe('a stream that starts', () => {
  it('reaches everyone who can enter the room but the streamer, and nobody else', async () => {
    const restricted = await newRoom();
    await env.DB.prepare("UPDATE rooms SET visibility = 'restricted' WHERE id = ?")
      .bind(restricted)
      .run();
    const admin = await phone(USERS.admin.id);
    const guest = await phone(USERS.guest1.id);
    await env.DB.prepare(
      `INSERT INTO room_access (room_id, user_id, can_view, can_stream, granted_by, granted_at)
       VALUES (?, ?, 1, 0, ?, 1)`,
    )
      .bind(restricted, USERS.guest1.id, USERS.owner.id)
      .run();
    await phone(USERS.member1.id);
    await phone(USERS.outsider.id);
    await phone(USERS.owner.id);
    await phone(USERS.admin.id, { streams: false });
    const streamId = await goLive(restricted, USERS.owner.id);
    await settled(2);
    expect(tokens()).toEqual([admin.token, guest.token].sort());
    expect(sent[0]?.data).toMatchObject({ kind: 'stream', room: restricted, ref: streamId });
    expect((await notice(admin.key, sent[0]?.data ?? {})).body.notice).toMatchObject({
      userName: `Name ${USERS.owner.id}`,
    });
    // Over by the time the phone wakes up: nothing to show.
    await env.DB.prepare('UPDATE stream_starts SET ended_at = 1 WHERE stream_id = ?')
      .bind(streamId)
      .run();
    expect((await notice(admin.key, sent[0]?.data ?? {})).body).toEqual({ notice: null });
  });

  it('is not news again when the same person restarts it within minutes', async () => {
    const roomId = await newRoom();
    await phone(USERS.member1.id);
    await env.DB.prepare(
      `INSERT INTO stream_starts (stream_id, space_id, room_id, user_id, started_at)
       VALUES ('st_before', ?, ?, ?, ?)`,
    )
      .bind(SPACE_ID, roomId, USERS.owner.id, Date.now() - 60_000)
      .run();
    await goLive(roomId, USERS.owner.id);
    await quiet();
    expect(sent).toEqual([]);
  });

  it('goes to a crowd in batches that fit the limit of requests, and forgets dead phones', async () => {
    const roomId = await newRoom();
    const ana = await phone(USERS.member1.id);
    const crowd = PUSH_BATCH + 5;
    const now = Date.now();
    await env.DB.batch(
      Array.from({ length: crowd }, (_, i) => [
        env.DB.prepare(
          `INSERT INTO app_tokens (id, user_id, client, device_name, token_hash, created_at, expires_at)
           VALUES (?1, ?2, 'openlive-mobile', 'Phone', ?1, 1, ?3)`,
        ).bind(`at_crowd${i}`, USERS.member2.id, now + HOUR),
        env.DB.prepare(
          `INSERT INTO push_devices
             (id, app_token_id, user_id, project_id, token, key_hash, mentions, streams, updated_at)
           VALUES (?1, ?2, ?3, 'test-project', ?1, ?1, 1, 1, 1)`,
        ).bind(`pd_crowd${i}`, `at_crowd${i}`, USERS.member2.id),
      ]).flat(),
    );
    google.refuse.set('pd_crowd3', { status: 404, errorCode: 'UNREGISTERED' });
    google.refuse.set('pd_crowd4', { status: 503, errorCode: 'UNAVAILABLE' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await goLive(roomId, USERS.owner.id);
    await settled(crowd - 1);
    expect(tokens()).toContain(ana.token);
    expect(sent).toHaveLength(crowd - 1);
    const left = await env.DB.prepare(
      "SELECT id FROM push_devices WHERE id IN ('pd_crowd3', 'pd_crowd4')",
    ).all();
    expect(left.results).toEqual([{ id: 'pd_crowd4' }]);
  });
});

describe('a phone', () => {
  it('stops hearing from the server, and reading it, when it signs out or turns push off', async () => {
    const roomId = await textRoom();
    const out = await phone(USERS.member1.id);
    const off = await phone(USERS.member1.id);
    expect((await api('DELETE', '/app/token', out.app)).status).toBe(204);
    expect((await api('DELETE', '/push/device', off.app)).status).toBe(204);
    await write(roomId, USERS.member2.id, `@Name ${USERS.member1.id}`, [USERS.member1.id]);
    await quiet();
    expect(sent).toEqual([]);
    for (const { key } of [out, off]) {
      expect((await notice(key, { kind: 'test', room: '', ref: '' })).status).toBe(401);
    }
    expect((await api('GET', '/push', off.app)).body.device).toBeNull();
  });

  it('reads notices with its key and nothing else', async () => {
    const { key } = await phone(USERS.member1.id);
    expect((await api('GET', '/me', key)).status).toBe(401);
    expect((await api('GET', '/push', key)).status).toBe(401);
  });

  it('is told when the instance has no Firebase project', async () => {
    const app = await signIn(USERS.member1.id);
    const res = await worker.fetch(
      new Request('http://localhost/api/push', { headers: { Authorization: `Bearer ${app}` } }),
      { ...env, FIREBASE_SERVICE_ACCOUNT: undefined },
      createExecutionContext(),
    );
    expect(await res.json()).toEqual({ firebase: null, device: null });
  });
});

describe('the admin', () => {
  const asAdmin = async (
    method: string,
    path: string,
    body?: unknown,
    extra: Partial<Env> = {},
  ) => {
    const res = await worker.fetch(
      new Request(`http://localhost/api${path}`, {
        method,
        headers: { [DEV_USER_HEADER]: USERS.owner.id, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { ...env, ...extra },
      createExecutionContext(),
    );
    return { status: res.status, body: (await res.json()) as Json };
  };
  beforeEach(async () => {
    forgetStoredCredentials();
    await env.DB.prepare('UPDATE users SET is_platform_admin = 1 WHERE id = ?')
      .bind(USERS.owner.id)
      .run();
  });

  it('sends a test to their own phones only, and hears what is wrong', async () => {
    expect((await call('POST', '/admin/push/test', USERS.member1.id)).status).toBe(403);
    expect((await asAdmin('POST', '/admin/push/test')).body).toEqual({ devices: 0, sent: 0 });
    const mine = await phone(USERS.owner.id);
    await phone(USERS.member1.id);
    expect((await asAdmin('POST', '/admin/push/test')).body).toEqual({ devices: 1, sent: 1 });
    expect(tokens()).toEqual([mine.token]);
    google.token = 400;
    forgetAccessToken();
    expect((await asAdmin('POST', '/admin/push/test')).body).toMatchObject({ code: 'auth_failed' });
  });

  it('stores a project Google accepts, encrypted, and refuses files that do not fit', async () => {
    const bare = {
      CREDENTIALS_KEY: 'test-credentials-key-0123456789abcdef',
      FIREBASE_SERVICE_ACCOUNT: undefined,
      FIREBASE_GOOGLE_SERVICES: undefined,
    };
    const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT ?? '';
    const googleServices = env.FIREBASE_GOOGLE_SERVICES ?? '';
    const save = async (firebase: Json) =>
      (await asAdmin('PUT', '/admin/credentials', { firebase }, bare)).body.results[0];
    expect(await save({ serviceAccount: googleServices, googleServices })).toMatchObject({
      code: 'service_account_invalid',
    });
    expect(
      await save({
        serviceAccount,
        googleServices: googleServices.replace('dev.hfps.openlive', 'com.example.other'),
      }),
    ).toMatchObject({ code: 'google_services_invalid' });
    expect(
      await save({
        serviceAccount,
        googleServices: googleServices.replace('test-project', 'other-project'),
      }),
    ).toMatchObject({ code: 'project_mismatch' });
    google.token = 400;
    expect(await save({ serviceAccount, googleServices })).toMatchObject({ code: 'auth_failed' });
    google.token = 200;
    expect(await save({ serviceAccount, googleServices })).toEqual({
      id: 'push',
      outcome: 'saved',
    });
    const { results } = await env.DB.prepare('SELECT value_json FROM platform_settings').all();
    expect(JSON.stringify(results)).not.toContain('PRIVATE KEY');
    const status = await asAdmin('GET', '/admin/credentials', undefined, bare);
    expect(status.body.items.push).toBe('stored');
    expect(JSON.stringify(status.body)).not.toContain('PRIVATE KEY');
    // A Worker secret wins and is not replaced from here.
    const kept = await asAdmin(
      'PUT',
      '/admin/credentials',
      { firebase: null },
      {
        CREDENTIALS_KEY: bare.CREDENTIALS_KEY,
        FIREBASE_SERVICE_ACCOUNT: serviceAccount.replace('push@', 'other@'),
      },
    );
    expect(kept.body.results[0].outcome).toBe('kept');
    await env.DB.prepare("DELETE FROM platform_settings WHERE key = 'credentials'").run();
    forgetStoredCredentials();
  });
});

// ---- Browsers (Web Push) ----

const unbase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0));
const utf8 = (text: string) => new TextEncoder().encode(text);

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: string | Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const params = {
    name: 'HKDF',
    hash: 'SHA-256',
    salt,
    info: typeof info === 'string' ? utf8(info) : info,
  };
  return new Uint8Array(await crypto.subtle.deriveBits(params, key, bytes * 8));
}

/** The browser's half of RFC 8291. */
async function decrypt(body: Uint8Array, keys: CryptoKeyPair, mine: Uint8Array, auth: Uint8Array) {
  const salt = body.slice(0, 16);
  const theirs = body.slice(21, 86);
  const ec = { name: 'ECDH', namedCurve: 'P-256' };
  const params = {
    name: 'ECDH',
    public: await crypto.subtle.importKey('raw', theirs, ec, false, []),
  } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(params, keys.privateKey, 256));
  const info = new Uint8Array([...utf8('WebPush: info\0'), ...mine, ...theirs]);
  const ikm = await hkdf(auth, shared, info, 32);
  const raw = await hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16);
  const iv = await hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12);
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, body.slice(86));
  // The last byte marks the end of the record.
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1))) as Json;
}

async function web(method: string, path: string, cookie: string, body?: unknown) {
  const res = await exports.default.fetch(`http://localhost/api${path}`, {
    method,
    headers: {
      Cookie: `ol_session=${cookie}`,
      Origin: 'http://localhost',
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  const rotated = /ol_session=([\w-]{43})/.exec(res.headers.get('Set-Cookie') ?? '')?.[1];
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Json, rotated };
}

let browsers = 0;
/** A signed-in browser with notifications on. */
async function browser(userId: string, choice: Record<string, unknown> = {}) {
  const { token: cookie, sessionId } = await createSession(
    new Request('http://localhost/'),
    env,
    userId,
  );
  const { publicKey } = (await web('GET', '/push/web', cookie)).body;
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const mine = new Uint8Array(
    (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const registration = {
    endpoint: `${PUSH_SERVICE}${++browsers}`,
    keys: { p256dh: base64url(mine), auth: base64url(auth) },
    mentions: true,
    streams: true,
    locale: 'en',
    ...choice,
  };
  expect((await web('PUT', '/push/web', cookie, registration)).status).toBe(204);
  const { endpoint } = registration;
  return {
    cookie,
    sessionId,
    publicKey: publicKey as string,
    endpoint,
    registration,
    /** The messages that reached it, as its service worker reads them. */
    read: () =>
      Promise.all(
        posted.filter((p) => p.url === endpoint).map((p) => decrypt(p.body, keys, mine, auth)),
      ),
  };
}

const urls = () => posted.map((p) => p.url).sort();
async function delivered(count: number) {
  await vi.waitFor(() => expect(posted.length).toBeGreaterThanOrEqual(count), { timeout: 3_000 });
  await new Promise((r) => setTimeout(r, 150));
}
async function socketOf(roomId: string, cookie: string): Promise<Client> {
  const client = Client.adopt(
    await exports.default.fetch(`http://localhost/ws/rooms/${roomId}`, {
      headers: { Upgrade: 'websocket', Cookie: `ol_session=${cookie}` },
    }),
  );
  await client.request('hello', {
    protocol: { major: 1, minor: 27 },
    client: 'web',
    clientVersion: '0.0.0',
  });
  return client;
}

describe('a browser', () => {
  it('gets a message only it can read, signed by the instance', async () => {
    const roomId = await textRoom();
    const ana = await browser(USERS.member1.id);
    await browser(USERS.member2.id);
    await browser(USERS.admin.id);
    const text = `private words for @Name ${USERS.member1.id}`;
    const ref = await write(roomId, USERS.member2.id, text, [USERS.member1.id]);
    await delivered(1);
    expect(urls()).toEqual([ana.endpoint]);
    const slug = await env.DB.prepare('SELECT slug FROM rooms WHERE id = ?')
      .bind(roomId)
      .first<string>('slug');
    expect(await ana.read()).toEqual([
      {
        kind: 'mention',
        title: expect.stringMatching(`^Name ${USERS.member2.id} in .*Room`),
        body: text,
        url: `/s/space/r/${slug}`,
        tag: ref,
      },
    ]);
    const [message] = posted;
    expect(new TextDecoder('latin1').decode(message?.body)).not.toContain('private');
    expect(message?.headers.get('content-encoding')).toBe('aes128gcm');
    expect(Number(message?.headers.get('ttl'))).toBeGreaterThan(0);
    // RFC 8292: a token for this push service, signed with the key the browser subscribed with.
    const [, jwt = '', key] =
      /^vapid t=(.+), k=(.+)$/.exec(message?.headers.get('authorization') ?? '') ?? [];
    expect(key).toBe(ana.publicKey);
    const [header = '', claims = '', signature = ''] = jwt.split('.');
    const signing = { name: 'ECDSA', namedCurve: 'P-256' };
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        await crypto.subtle.importKey('raw', unbase64url(ana.publicKey), signing, false, [
          'verify',
        ]),
        unbase64url(signature),
        utf8(`${header}.${claims}`),
      ),
    ).toBe(true);
    const { aud, exp, sub } = JSON.parse(new TextDecoder().decode(unbase64url(claims))) as Json;
    expect({ aud, sub }).toEqual({
      aud: 'https://push.example.com',
      sub: 'https://openlive.example',
    });
    // Push services refuse more than a day.
    expect(exp * 1000 - Date.now()).toBeLessThan(24 * HOUR);
    expect(exp * 1000).toBeGreaterThan(Date.now());
  });

  it('gets nothing for a room it has on screen, also after its session is renewed', async () => {
    const roomId = await textRoom();
    const here = await browser(USERS.member1.id);
    const elsewhere = await browser(USERS.member1.id);
    await browser(USERS.member1.id, { mentions: false });
    const socket = await socketOf(roomId, here.cookie);
    socket.send('room.viewing', { viewing: true });
    // Two days later the next request renews the session, with a new id.
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?')
      .bind(Date.now() + SESSION_TTL_MS - 48 * HOUR, here.sessionId)
      .run();
    const renewed = await web('GET', '/push/web', here.cookie);
    expect(renewed.rotated).toBeTruthy();
    expect(renewed.body.browser).toMatchObject({ endpoint: here.endpoint });
    const mention = `@Name ${USERS.member1.id}`;
    await write(roomId, USERS.member2.id, mention, [USERS.member1.id]);
    await delivered(1);
    expect(urls()).toEqual([elsewhere.endpoint]);

    posted = [];
    socket.send('room.viewing', { viewing: false });
    await write(roomId, USERS.member2.id, mention, []);
    await delivered(2);
    expect(urls()).toEqual([here.endpoint, elsewhere.endpoint].sort());
    socket.close();
  });

  it('hears of a stream only in a room its person can enter, in their language, once', async () => {
    const roomId = await newRoom();
    await env.DB.prepare("UPDATE rooms SET visibility = 'restricted' WHERE id = ?")
      .bind(roomId)
      .run();
    const admin = await browser(USERS.admin.id, { locale: 'pt-BR' });
    await browser(USERS.admin.id, { streams: false });
    await browser(USERS.member1.id);
    // In no space, let into this room alone: the link is the room's own.
    const guest = await browser(USERS.outsider.id);
    await env.DB.prepare(
      `INSERT INTO room_access (room_id, user_id, can_view, can_stream, granted_by, granted_at)
       VALUES (?, ?, 1, 0, ?, 1)`,
    )
      .bind(roomId, USERS.outsider.id, USERS.owner.id)
      .run();
    await browser(USERS.owner.id);
    await goLive(roomId, USERS.owner.id);
    await delivered(2);
    expect(urls()).toEqual([admin.endpoint, guest.endpoint].sort());
    expect(await guest.read()).toMatchObject([{ url: `/rooms/${roomId}` }]);
    expect(await admin.read()).toMatchObject([
      { kind: 'stream', title: `Name ${USERS.owner.id} está ao vivo` },
    ]);
    posted = [];
    await env.DB.prepare(
      `INSERT INTO stream_starts (stream_id, space_id, room_id, user_id, started_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(`st_${roomId}`, SPACE_ID, roomId, USERS.admin.id, Date.now() - 60_000)
      .run();
    await browser(USERS.owner.id);
    await goLive(roomId, USERS.admin.id);
    await delivered(0);
    expect(posted).toEqual([]);
  });

  it('is one of a crowd told in batches, and forgotten when its push service says so', async () => {
    const roomId = await newRoom();
    const { registration } = await browser(USERS.member1.id);
    const crowd = PUSH_BATCH + 5;
    await env.DB.batch(
      Array.from({ length: crowd }, (_, i) => [
        env.DB.prepare(
          'INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        ).bind(`crowd${i}`, USERS.member2.id, i, Date.now() + HOUR),
        env.DB.prepare(
          `INSERT INTO push_browsers
             (endpoint, session_id, user_id, p256dh, auth, mentions, streams, locale, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, 1, 'en', 1)`,
        ).bind(
          `${PUSH_SERVICE}crowd${i}`,
          `crowd${i}`,
          USERS.member2.id,
          registration.keys.p256dh,
          registration.keys.auth,
        ),
      ]).flat(),
    );
    pushService.set(`${PUSH_SERVICE}crowd3`, 410);
    pushService.set(`${PUSH_SERVICE}crowd4`, 503);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await goLive(roomId, USERS.owner.id);
    await delivered(crowd - 1);
    expect(posted).toHaveLength(crowd - 1);
    // Each batch signs once per push service: 46 browsers are two invocations.
    expect(new Set(posted.map((p) => p.headers.get('authorization'))).size).toBe(2);
    const left = await env.DB.prepare(
      `SELECT endpoint FROM push_browsers WHERE endpoint LIKE '%crowd3' OR endpoint LIKE '%crowd4'`,
    ).all();
    expect(left.results).toEqual([{ endpoint: `${PUSH_SERVICE}crowd4` }]);
  });

  it('hears nothing more once turned off, signed out, revoked or used by someone else', async () => {
    const roomId = await textRoom();
    const [off, out, revoked, shared, kept] = [
      await browser(USERS.member1.id),
      await browser(USERS.member1.id),
      await browser(USERS.member1.id),
      await browser(USERS.member1.id),
      await browser(USERS.member1.id),
    ];
    expect((await web('DELETE', '/push/web', off.cookie)).status).toBe(204);
    expect((await web('GET', '/push/web', off.cookie)).body.browser).toBeNull();
    expect((await web('POST', '/auth/logout', out.cookie)).status).toBe(204);
    const path = `/me/sessions/${revoked.sessionId}`;
    expect((await web('DELETE', path, kept.cookie)).status).toBe(204);
    await browser(USERS.admin.id, { endpoint: shared.endpoint });
    await write(roomId, USERS.member2.id, `@Name ${USERS.member1.id}`, [USERS.member1.id]);
    await delivered(1);
    expect(urls()).toEqual([kept.endpoint]);
  });

  it('needs a browser session and a public https address', async () => {
    const app = await signIn(USERS.member1.id);
    expect((await api('GET', '/push/web', app)).status).toBe(403);
    const { cookie, registration } = await browser(USERS.member1.id);
    for (const endpoint of [
      'http://push.example.com/1',
      'https://10.0.0.1/1',
      'https://[::1]/1',
      'https://localhost/1',
      'https://push.example.com:8443/1',
      'https://user@push.example.com/1',
    ]) {
      const res = await web('PUT', '/push/web', cookie, { ...registration, endpoint });
      expect([endpoint, res.status]).toEqual([endpoint, 400]);
    }
  });
});

describe("the instance's own keys", () => {
  const publicKey = async (cookie: string, secret?: string) => {
    const res = await worker.fetch(
      new Request('http://localhost/api/push/web', { headers: { Cookie: `ol_session=${cookie}` } }),
      { ...env, ...(secret ? { SESSION_SECRET: secret } : {}) },
      createExecutionContext(),
    );
    return ((await res.json()) as Json).publicKey as string;
  };
  const clear = () => env.DB.prepare("DELETE FROM platform_settings WHERE key = 'web_push'").run();

  it('are made once, kept sealed, and made again when the secret that seals them changes', async () => {
    const { cookie } = await browser(USERS.member1.id);
    await clear();
    const [first, second] = await Promise.all([publicKey(cookie), publicKey(cookie)]);
    expect(first).toMatch(/^B[\w-]{86}$/);
    expect(second).toBe(first);
    const stored = await env.DB.prepare(
      "SELECT value_json FROM platform_settings WHERE key = 'web_push'",
    ).first<string>('value_json');
    expect(stored).not.toContain('"d"');
    const count = () => env.DB.prepare('SELECT count(*) AS n FROM push_browsers').first('n');
    expect(await count()).toBe(1);
    // Subscriptions made with the old key can never be sent to again.
    expect(await publicKey(cookie, 'another-session-secret')).not.toBe(first);
    expect(await count()).toBe(0);
    await clear();
  });
});

it("encrypts the Web Push standard's own example to the same bytes (RFC 8291, section 5)", async () => {
  const publicKey =
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const point = unbase64url(publicKey);
  const ec = { name: 'ECDH', namedCurve: 'P-256' };
  const publicJwk = {
    kty: 'EC',
    crv: 'P-256',
    x: base64url(point.slice(1, 33)),
    y: base64url(point.slice(33)),
  };
  const privateJwk = { ...publicJwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const body = await encrypt(
    'When I grow up, I want to be a watermelon',
    {
      p256dh:
        'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    },
    {
      salt: unbase64url('DGv6ra1nlYgDCS1FRnbzlw'),
      keys: {
        publicKey: await crypto.subtle.importKey('jwk', publicJwk, ec, true, []),
        privateKey: await crypto.subtle.importKey('jwk', privateJwk, ec, false, ['deriveBits']),
      },
    },
  );
  expect(base64url(body)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS' +
      '6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Q' +
      'ulcy4a-fN',
  );
});
