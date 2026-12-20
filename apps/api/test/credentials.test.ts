// SPDX-License-Identifier: AGPL-3.0-only
import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOUDFLARE_API } from '../src/api/credentials';
import {
  CREDENTIALS_SETTING,
  CredentialsKeyMissing,
  forgetStoredCredentials,
  mergeCredentials,
  openCredentials,
  readStoredCredentials,
  sealCredentials,
  withStoredCredentials,
} from '../src/credentials/store';
import worker from '../src/index';
import { realtimeConfig } from '../src/rtc/realtime';
import { DEV_USER_HEADER } from '../src/room/identity';
import { type Json, migrate, newUser } from './api-helpers';
import { json, send, setCookies } from './auth-helpers';

// Provider credentials stored in D1 by the first-run onboarding (ADR 0058): the sealing, the
// precedence of the Worker's own secrets, the provisioning with Cloudflare's API faked, who may
// use it, and the first-run sign-in with the install code.

beforeAll(migrate);
beforeEach(async () => {
  forgetStoredCredentials();
  await env.DB.prepare('DELETE FROM platform_settings WHERE key = ?')
    .bind(CREDENTIALS_SETTING)
    .run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const KEY = 'test-credentials-key-0123456789abcdef';

/** A button instance before its onboarding: none of the provider secrets the test env sets. */
const BARE: Partial<Env> = {
  CREDENTIALS_KEY: KEY,
  REALTIME_APP_ID: undefined,
  REALTIME_APP_TOKEN: undefined,
  TURN_KEY_ID: undefined,
  TURN_KEY_TOKEN: undefined,
  DISCORD_CLIENT_ID: undefined,
  DISCORD_CLIENT_SECRET: undefined,
  CLOUDFLARE_API_TOKEN: undefined,
  CLOUDFLARE_ACCOUNT_ID: undefined,
};

async function call(
  method: string,
  path: string,
  userId: string,
  overrides: Partial<Env>,
  body?: unknown,
): Promise<{ status: number; text: string; body: Json }> {
  const request = new Request(`http://localhost/api${path}`, {
    method,
    headers: {
      [DEV_USER_HEADER]: userId,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const res = await worker.fetch(request, { ...env, ...overrides }, createExecutionContext());
  const text = await res.text();
  return { status: res.status, text, body: text ? (JSON.parse(text) as Json) : null };
}

// Built, not written out: the leak check flags 32 hex digits in a file.
const ACCOUNT = 'f'.repeat(32);

/** Cloudflare's API: one account, and every create succeeds (unless `refuse` names its path). */
function cloudflare(refuse: string[] = []) {
  const calls: { url: string; body: Json }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (!url.startsWith(CLOUDFLARE_API)) throw new Error(`unexpected fetch to ${url}`);
    const path = url.slice(CLOUDFLARE_API.length).split('?')[0] ?? '';
    if (refuse.some((p) => path.endsWith(p))) {
      return Response.json({ success: false, errors: [{ code: 10000 }] }, { status: 403 });
    }
    const ok = (result: unknown) => Response.json({ success: true, result });
    if (path === '/accounts') return ok([{ id: ACCOUNT }]);
    if (path === `/accounts/${ACCOUNT}/calls/apps`)
      return ok({ uid: 'new-app', secret: 'app-secret' });
    if (path === `/accounts/${ACCOUNT}/calls/turn_keys`)
      return ok({ uid: 'new-turn', secret: 'turn-secret' });
    if (path === `/accounts/${ACCOUNT}/challenges/widgets`) {
      return ok({ sitekey: 'new-sitekey', secret: 'widget-secret' });
    }
    throw new Error(`unexpected Cloudflare call ${path}`);
  });
  return calls;
}

describe('sealing', () => {
  it('round-trips, and fails closed on a missing or wrong key or tampering', async () => {
    const values = { REALTIME_APP_ID: 'a', REALTIME_APP_TOKEN: 'secret-token' };
    const sealed = await sealCredentials(KEY, values);
    expect(sealed).not.toContain('secret-token');
    expect(await openCredentials(KEY, sealed)).toEqual(values);

    await expect(sealCredentials(undefined, values)).rejects.toBeInstanceOf(CredentialsKeyMissing);
    await expect(sealCredentials('  ', values)).rejects.toBeInstanceOf(CredentialsKeyMissing);
    await expect(openCredentials(undefined, sealed)).rejects.toBeInstanceOf(CredentialsKeyMissing);
    await expect(openCredentials('another-key', sealed)).rejects.toThrow();
    const parsed = JSON.parse(sealed) as { data: string };
    const flipped = `${parsed.data.slice(0, 4)}${parsed.data[4] === 'A' ? 'B' : 'A'}${parsed.data.slice(5)}`;
    await expect(
      openCredentials(KEY, JSON.stringify({ ...parsed, data: flipped })),
    ).rejects.toThrow();
  });

  it('uses a new IV every time', async () => {
    const a = JSON.parse(await sealCredentials(KEY, { APP_ORIGIN: 'x' })) as { iv: string };
    const b = JSON.parse(await sealCredentials(KEY, { APP_ORIGIN: 'x' })) as { iv: string };
    expect(a.iv).not.toBe(b.iv);
  });
});

describe('precedence', () => {
  const stored = {
    REALTIME_APP_ID: 'd1-app',
    REALTIME_APP_TOKEN: 'd1-token',
    TURN_KEY_ID: 'd1-turn',
    TURN_KEY_TOKEN: 'd1-turn-token',
    RESEND_API_KEY: 'd1-resend',
    EMAIL_FROM: 'Openlive <d1@example.com>',
  };

  it('takes a group from D1 only when env sets none of it', () => {
    const merged = mergeCredentials(
      {
        ...env,
        REALTIME_APP_ID: 'env-app',
        REALTIME_APP_TOKEN: 'env-token',
        TURN_KEY_ID: '',
        TURN_KEY_TOKEN: undefined,
        RESEND_API_KEY: undefined,
        EMAIL_FROM: 'Openlive <env@example.com>',
      },
      stored,
    );
    expect([merged.REALTIME_APP_ID, merged.REALTIME_APP_TOKEN]).toEqual(['env-app', 'env-token']);
    expect([merged.TURN_KEY_ID, merged.TURN_KEY_TOKEN]).toEqual(['d1-turn', 'd1-turn-token']);
    // EMAIL_FROM is set in env, so the D1 Resend pair is not half-applied.
    expect(merged.RESEND_API_KEY).toBeUndefined();
    expect(merged.EMAIL_FROM).toBe('Openlive <env@example.com>');
  });

  it('never reads D1 without CREDENTIALS_KEY (instances made by the setup)', async () => {
    const DB = {
      prepare: () => {
        throw new Error('D1 must not be read');
      },
    } as unknown as D1Database;
    const bare = { ...env, DB, CREDENTIALS_KEY: undefined };
    expect(await withStoredCredentials(bare)).toBe(bare);
  });

  it('lets the Worker see stored values, and env still wins', async () => {
    const admin = await newUser('prec', { platformAdmin: true });
    await call('PUT', '/admin/credentials', admin, BARE, {
      resend: { apiKey: 'd1-resend', from: 'Openlive <d1@example.com>' },
    });
    forgetStoredCredentials();
    const fromD1 = await withStoredCredentials({ ...env, ...BARE, EMAIL_FROM: '' });
    expect(fromD1.RESEND_API_KEY).toBe('d1-resend');
    forgetStoredCredentials();
    const fromEnv = await withStoredCredentials({ ...env, ...BARE, RESEND_API_KEY: 'env-resend' });
    expect(fromEnv.RESEND_API_KEY).toBe('env-resend');
  });
});

describe('/api/admin/credentials', () => {
  it('is for the platform admin only', async () => {
    const member = await newUser('member');
    for (const [method, body] of [
      ['GET', undefined],
      ['PUT', { cloudflare: { token: 'x' } }],
    ] as const) {
      const res = await call(method, '/admin/credentials', member, BARE, body);
      expect(res.status).toBe(403);
    }
  });

  it('refuses to store without CREDENTIALS_KEY', async () => {
    const admin = await newUser('nokey', { platformAdmin: true });
    const calls = cloudflare();
    const res = await call(
      'PUT',
      '/admin/credentials',
      admin,
      { ...BARE, CREDENTIALS_KEY: '' },
      {
        cloudflare: { token: 'cf-token' },
      },
    );
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ code: 'credentials_key_missing' });
    expect(calls).toHaveLength(0);
    const status = await call('GET', '/admin/credentials', admin, { ...BARE, CREDENTIALS_KEY: '' });
    expect(status.body.state).toBe('key_missing');
  });

  it('creates the Realtime app, TURN key and Turnstile widget, sealed, without the token', async () => {
    const admin = await newUser('prov', { platformAdmin: true });
    const calls = cloudflare();
    const res = await call('PUT', '/admin/credentials', admin, BARE, {
      cloudflare: { token: 'cf-provisioning-token' },
      analytics: { token: 'cf-analytics-token' },
    });
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      { id: 'sfu', outcome: 'created' },
      { id: 'turn', outcome: 'created' },
      { id: 'turnstile', outcome: 'created' },
      { id: 'analytics', outcome: 'saved' },
    ]);
    expect(res.text).not.toMatch(/secret|token-/);
    const widget = calls.find((c) => c.url.endsWith('/challenges/widgets'));
    expect(widget?.body).toEqual({
      name: 'Openlive localhost',
      domains: ['localhost'],
      mode: 'managed',
    });

    const row = await env.DB.prepare('SELECT value_json FROM platform_settings WHERE key = ?')
      .bind(CREDENTIALS_SETTING)
      .first<{ value_json: string }>();
    expect(row?.value_json).not.toMatch(/app-secret|turn-secret|widget-secret|cf-/);
    const { values } = await readStoredCredentials({ ...env, ...BARE });
    expect(values).toEqual({
      REALTIME_APP_ID: 'new-app',
      REALTIME_APP_TOKEN: 'app-secret',
      TURN_KEY_ID: 'new-turn',
      TURN_KEY_TOKEN: 'turn-secret',
      TURNSTILE_SITE_KEY: 'new-sitekey',
      TURNSTILE_SECRET_KEY: 'widget-secret',
      CLOUDFLARE_API_TOKEN: 'cf-analytics-token',
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
    });
    expect(JSON.stringify(values)).not.toContain('cf-provisioning-token');

    // The SFU proxy and the login page now use them.
    const merged = await withStoredCredentials({ ...env, ...BARE });
    expect(realtimeConfig(merged)).toEqual({
      appId: 'new-app',
      appToken: 'app-secret',
      turn: { keyId: 'new-turn', keyToken: 'turn-secret' },
    });
    const status = await call('GET', '/admin/credentials', admin, BARE);
    expect(status.body).toMatchObject({
      state: 'ok',
      items: { sfu: 'stored', turn: 'stored', turnstile: 'stored', analytics: 'stored' },
    });
    expect(status.text).not.toMatch(/secret/);

    // Asking again creates nothing new.
    const again = await call('PUT', '/admin/credentials', admin, BARE, {
      cloudflare: { token: 'cf-provisioning-token' },
    });
    expect(again.body.results.map((r: Json) => r.outcome)).toEqual(['kept', 'kept', 'kept']);
    expect(calls.filter((c) => c.url.includes('/calls/apps'))).toHaveLength(1);
  });

  it('keeps what the Worker has as secrets and creates nothing for it', async () => {
    const admin = await newUser('envwins', { platformAdmin: true });
    const calls = cloudflare();
    const res = await call(
      'PUT',
      '/admin/credentials',
      admin,
      {
        ...BARE,
        REALTIME_APP_ID: 'env-app',
        REALTIME_APP_TOKEN: 'env-token',
        DISCORD_CLIENT_ID: '1234567',
        DISCORD_CLIENT_SECRET: 'env',
      },
      {
        cloudflare: { token: 'cf-token' },
        discord: { clientId: '7654321', clientSecret: 'pasted' },
      },
    );
    expect(res.body.results).toContainEqual({ id: 'sfu', outcome: 'kept' });
    expect(res.body.results).toContainEqual({ id: 'discord', outcome: 'kept' });
    expect(calls.some((c) => c.url.endsWith('/calls/apps'))).toBe(false);
    const { values } = await readStoredCredentials({ ...env, ...BARE });
    expect(values.REALTIME_APP_ID).toBeUndefined();
    expect(values.DISCORD_CLIENT_ID).toBeUndefined();
  });

  it('reports a refused step and still stores what was created', async () => {
    const admin = await newUser('partial', { platformAdmin: true });
    cloudflare(['/challenges/widgets']);
    const res = await call('PUT', '/admin/credentials', admin, BARE, {
      cloudflare: { token: 'cf-token' },
    });
    expect(res.body.results).toEqual([
      { id: 'sfu', outcome: 'created' },
      { id: 'turn', outcome: 'created' },
      { id: 'turnstile', outcome: 'failed', code: 'auth_failed' },
    ]);
    const { values } = await readStoredCredentials({ ...env, ...BARE });
    expect(values.REALTIME_APP_ID).toBe('new-app');
    expect(values.TURNSTILE_SITE_KEY).toBeUndefined();
  });

  it('stores and removes the login providers', async () => {
    const admin = await newUser('login', { platformAdmin: true });
    const res = await call('PUT', '/admin/credentials', admin, BARE, {
      resend: { apiKey: 're_key', from: 'Openlive <login@example.com>' },
      discord: { clientId: '1234567', clientSecret: 'discord-secret' },
    });
    expect(res.body.results).toEqual([
      { id: 'email', outcome: 'saved' },
      { id: 'discord', outcome: 'saved' },
    ]);
    const removed = await call('PUT', '/admin/credentials', admin, BARE, { discord: null });
    expect(removed.body.results).toEqual([{ id: 'discord', outcome: 'removed' }]);
    const { values } = await readStoredCredentials({ ...env, ...BARE });
    expect(values.RESEND_API_KEY).toBe('re_key');
    expect(values.DISCORD_CLIENT_ID).toBeUndefined();
  });
});

describe('first run', () => {
  // The suites above made platform admins; a first run needs an instance without one.
  beforeAll(async () => {
    await env.DB.prepare('UPDATE users SET is_platform_admin = 0').run();
  });
  // A button instance on its own workers.dev address: no APP_ORIGIN, no login method yet.
  const ORIGIN = 'https://openlive-test.example.workers.dev';
  const FIRST: Partial<Env> = {
    ...BARE,
    APP_ORIGIN: '',
    EMAIL_FROM: '',
    INSTALL_CODE: 'first-run-install-code',
  };
  const firstRun = (code: string, extra: Partial<Env> = {}) =>
    send('/api/admin/first-run', {
      method: 'POST',
      origin: ORIGIN,
      body: { code, email: 'Admin@Example.com', displayName: 'Admin' },
      env: { ...FIRST, ...extra },
    });

  it('is offered only while no login method works and nobody claimed the instance', async () => {
    const policy = async (extra: Partial<Env>) =>
      json(await send('/api/auth/policy', { origin: ORIGIN, env: { ...FIRST, ...extra } }));
    expect((await policy({})).firstRun).toBe(true);
    expect((await policy({ RESEND_API_KEY: 're_x' })).firstRun).toBeUndefined();
    expect((await policy({ INSTALL_CODE: '' })).firstRun).toBeUndefined();
    const res = await firstRun('first-run-install-code', { RESEND_API_KEY: 're_x' });
    expect(res.status).toBe(403);
    expect(await json(res)).toEqual({ code: 'admin_claim_unavailable' });
  });

  it('refuses another origin and a wrong code', async () => {
    const cross = await send('/api/admin/first-run', {
      method: 'POST',
      origin: ORIGIN,
      headers: { Origin: 'https://evil.example' },
      body: { code: 'first-run-install-code', email: 'a@example.com', displayName: 'A' },
      env: FIRST,
    });
    expect(cross.status).toBe(403);
    const wrong = await firstRun('guess');
    expect(wrong.status).toBe(403);
    expect(await json(wrong)).toEqual({ code: 'install_code_invalid' });
  });

  it('refuses an install code shorter than 20 characters, even when it matches', async () => {
    const short = { INSTALL_CODE: '  1234567890123456789  ' };
    const res = await firstRun('1234567890123456789', short);
    expect(res.status).toBe(403);
    expect(await json(res)).toEqual({ code: 'install_code_too_short', min: 20 });
    const users = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM users WHERE is_platform_admin = 1',
    ).first<{ n: number }>();
    expect(users?.n).toBe(0);
  });

  it('creates the admin with the install code and signs them in, once', async () => {
    const res = await firstRun('first-run-install-code');
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.user).toMatchObject({ displayName: 'Admin', isPlatformAdmin: true });
    expect(setCookies(res)['__Host-ol_session']?.value).toBeTruthy();
    const row = await env.DB.prepare('SELECT primary_email FROM users WHERE id = ?')
      .bind(body.user.id)
      .first<{ primary_email: string }>();
    expect(row?.primary_email).toBe('admin@example.com');

    // The onboarding then pins the address it ran on as the instance's APP_ORIGIN.
    const session = setCookies(res)['__Host-ol_session']?.value ?? '';
    const saved = await send('/api/admin/credentials', {
      method: 'PUT',
      origin: ORIGIN,
      cookies: { '__Host-ol_session': session },
      body: { resend: { apiKey: 're_key', from: 'Openlive <login@example.com>' } },
      env: FIRST,
    });
    expect(saved.status).toBe(200);
    const { values } = await readStoredCredentials({ ...env, ...FIRST });
    expect(values.APP_ORIGIN).toBe(ORIGIN);

    const again = await firstRun('first-run-install-code');
    expect(again.status).toBe(403);
    expect(await json(again)).toEqual({ code: 'admin_claim_unavailable' });
  });
});
