// SPDX-License-Identifier: AGPL-3.0-only
import { type ApiClient, ApiError, type FirebaseSettings } from '@openlive/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { PushRegistry } from '../src/push/registry.ts';

// What this phone registers with each server, against fake servers and a fake phone
// (docs/PROTOCOL.md 11.8). Without these rules a notification is lost, or comes after it was
// turned off.

const A = 'https://a.example.com';
const B = 'https://b.example.com';
const project = (name: string): FirebaseSettings => ({
  projectId: name,
  appId: `1:${name}:android:1`,
  apiKey: 'k',
  senderId: `sender-${name}`,
});

/** One server's side of the routes. */
class FakeServer {
  device: { id: string; token: string; mentions: boolean; streams: boolean } | null = null;
  registered = 0;
  down = false;
  constructor(
    readonly origin: string,
    public firebase: FirebaseSettings | null,
    private readonly old = false,
  ) {}
  api = {
    get: async () => {
      if (this.down) throw new ApiError(0, { code: 'network' });
      if (this.old) throw new ApiError(404, { code: 'not_found' });
      return { firebase: this.firebase, device: this.device && { id: this.device.id } };
    },
    send: async (method: string, _path: string, body: never) => {
      if (this.down) throw new ApiError(0, { code: 'network' });
      if (method === 'DELETE') {
        this.device = null;
        return null;
      }
      this.registered += 1;
      this.device = { ...(body as object), id: `pd_${this.origin}` } as FakeServer['device'];
      return { id: `pd_${this.origin}` };
    },
  } as unknown as ApiClient;
}

let phone: { file: string | null; tokens: Map<string, string>; allowed: boolean; asked: number };
beforeEach(() => {
  phone = { file: null, tokens: new Map(), allowed: true, asked: 0 };
});

/** The app starting on the phone. */
const start = () =>
  new PushRegistry({
    native: {
      available: () => true,
      token: async ({ projectId }) => {
        const token = phone.tokens.get(projectId) ?? `token-${projectId}`;
        phone.tokens.set(projectId, token);
        return token;
      },
      deleteToken: async ({ projectId }) => void phone.tokens.delete(projectId),
      load: () => phone.file,
      save: (json) => void (phone.file = json),
      clearRoom: () => undefined,
    },
    permitted: async (ask) => {
      if (ask) phone.asked += 1;
      return phone.allowed;
    },
    newKey: () => `olp_${'k'.repeat(43)}`,
  });

const sync = (push: PushRegistry, server: FakeServer) =>
  push.sync(server.origin, { name: 'S' }, server.api);

describe('push registration', () => {
  it('registers with every server through its own project, once', async () => {
    const [a, b] = [new FakeServer(A, project('pa')), new FakeServer(B, project('pb'))];
    const push = start();
    await Promise.all([sync(push, a), sync(push, b)]);
    expect([a.device?.token, b.device?.token]).toEqual(['token-pa', 'token-pb']);
    expect(push.view(A)).toEqual({
      status: 'on',
      choice: { on: true, mentions: true, streams: true },
    });
    // The next start has nothing to tell, and does not ask for the permission again.
    await sync(start(), a);
    expect(a.registered).toBe(1);
    expect(phone.asked).toBe(1);
  });

  it('registers again when Google changed the token or the server dropped the phone', async () => {
    const a = new FakeServer(A, project('pa'));
    await sync(start(), a);
    phone.tokens.set('pa', 'token-new');
    await sync(start(), a);
    expect(a.device?.token).toBe('token-new');
    await a.api.send('DELETE', '');
    await sync(start(), a);
    expect(a.device?.token).toBe('token-new');
  });

  it('keeps each switch, and the whole server off, across starts', async () => {
    const a = new FakeServer(A, project('pa'));
    const push = start();
    await sync(push, a);
    await push.choose(A, { name: 'S' }, a.api, { streams: false });
    expect(a.device).toMatchObject({ mentions: true, streams: false });
    await push.choose(A, { name: 'S' }, a.api, { on: false });
    expect(a.device).toBeNull();
    const next = start();
    await sync(next, a);
    expect(a.device).toBeNull();
    expect(next.view(A).status).toBe('off');
    await next.choose(A, { name: 'S' }, a.api, { on: true });
    expect(a.device).toMatchObject({ mentions: true, streams: false });
  });

  it('turned off without a network, it is off at the next start', async () => {
    const a = new FakeServer(A, project('pa'));
    const push = start();
    await sync(push, a);
    a.down = true;
    await push.choose(A, { name: 'S' }, a.api, { on: false });
    a.down = false;
    await sync(start(), a);
    expect(a.device).toBeNull();
  });

  it('says that a server sends none: without a project, or older than push', async () => {
    const push = start();
    for (const server of [new FakeServer(A, null), new FakeServer(B, null, true)]) {
      await sync(push, server);
      expect(push.view(server.origin).status).toBe('none');
    }
    expect(phone.asked).toBe(0);
  });

  it('forgets a server signed out of, but not the token another one still uses', async () => {
    const [a, b] = [new FakeServer(A, project('shared')), new FakeServer(B, project('shared'))];
    const push = start();
    await Promise.all([sync(push, a), sync(push, b)]);
    await push.forget(A);
    expect(phone.tokens.has('shared')).toBe(true);
    await push.forget(B);
    expect(phone.tokens.has('shared')).toBe(false);
    expect(phone.file).not.toContain('olp_');
  });

  it('does not register while Android blocks the notifications', async () => {
    const a = new FakeServer(A, project('pa'));
    phone.allowed = false;
    const push = start();
    await sync(push, a);
    expect(a.device).toBeNull();
    expect(push.view(A).status).toBe('blocked');
  });
});
