// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setEmailSenderForTests } from '../src/auth/email';
import { SITEVERIFY_URL } from '../src/auth/turnstile';
import { migrate } from './api-helpers';
import {
  discordLogin,
  discordUser,
  FakeSender,
  json,
  newEmail,
  send,
  setCookies,
  verify,
} from './auth-helpers';

// Turnstile on the magic-link form (auth/turnstile.ts). Off in the other suites (no keys in
// vitest.config.ts); here the keys come per request and siteverify is a fake.

beforeAll(migrate);

const ON: Partial<Env> = {
  TURNSTILE_SITE_KEY: 'test-site-key',
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
};

let mail: FakeSender;
beforeEach(() => {
  mail = new FakeSender();
  setEmailSenderForTests(mail);
});
afterEach(() => {
  setEmailSenderForTests(null);
  vi.restoreAllMocks();
});

/** Fake siteverify: `good-token` passes, anything else fails; `answer` overrides both. */
function mockSiteverify(answer?: () => Response | Promise<Response>) {
  const calls: FormData[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== SITEVERIFY_URL) throw new Error(`unexpected fetch to ${url}`);
    const form = init?.body as FormData;
    calls.push(form);
    if (answer) return answer();
    return form.get('response') === 'good-token'
      ? Response.json({ success: true, 'error-codes': [] })
      : Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
  });
  return calls;
}

const start = (body: Record<string, unknown>, extra: Parameters<typeof send>[1] = {}) =>
  send('/api/auth/email/start', { method: 'POST', body, env: ON, ...extra });

describe('Turnstile off (no keys)', () => {
  it('leaves the policy and the form as they were', async () => {
    expect(await json(await send('/api/auth/policy'))).toEqual({ signup: 'open' });
    const calls = mockSiteverify();
    const res = await send('/api/auth/email/start', {
      method: 'POST',
      body: { email: newEmail() },
    });
    expect(res.status).toBe(202);
    expect(calls).toHaveLength(0);
  });

  it('stays off with only one of the two keys', async () => {
    const policy = await send('/api/auth/policy', { env: { TURNSTILE_SITE_KEY: 'only-site' } });
    expect(await json(policy)).toEqual({ signup: 'open' });
  });
});

describe('Turnstile on', () => {
  it('gives the site key, never the secret, in the policy', async () => {
    const body = await json(await send('/api/auth/policy', { env: ON }));
    expect(body).toEqual({ signup: 'open', turnstileSiteKey: 'test-site-key' });
  });

  it('refuses a request without a token, before asking Cloudflare', async () => {
    const calls = mockSiteverify();
    const res = await start({ email: newEmail() });
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ code: 'captcha_failed' });
    expect(calls).toHaveLength(0);
    expect(mail.sent).toHaveLength(0);
  });

  it('sends the link with a token Cloudflare accepts, with the secret and the client IP', async () => {
    const calls = mockSiteverify();
    const email = newEmail();
    const res = await start(
      { email, turnstileToken: 'good-token' },
      { headers: { 'CF-Connecting-IP': '203.0.113.7' } },
    );
    expect(res.status).toBe(202);
    expect(mail.sent.at(-1)?.to).toBe(email);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.get('secret')).toBe('test-turnstile-secret');
    expect(calls[0]?.get('response')).toBe('good-token');
    expect(calls[0]?.get('remoteip')).toBe('203.0.113.7');
    // The link still signs in as before.
    expect((await verify(mail.lastToken())).status).toBe(303);
  });

  it('refuses a bad token without using up the rate limit or sending anything', async () => {
    mockSiteverify();
    const email = newEmail();
    const ip = { headers: { 'CF-Connecting-IP': '203.0.113.8' } };
    // More refusals than the per-address limit (3 per 15 minutes) allows requests.
    for (let i = 0; i < 5; i++) {
      const res = await start({ email, turnstileToken: 'bad-token' }, ip);
      expect(res.status).toBe(400);
      expect(await json(res)).toEqual({ code: 'captcha_failed' });
    }
    expect(mail.sent).toHaveLength(0);
    const ok = await start({ email, turnstileToken: 'good-token' }, ip);
    expect(ok.status).toBe(202);
  });

  it('fails closed when siteverify cannot answer', async () => {
    for (const answer of [
      () => new Response('bad gateway', { status: 502 }),
      () => Response.json({ success: false, 'error-codes': ['internal-error'] }),
      () => Promise.reject(new TypeError('network down')),
    ]) {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockSiteverify(answer);
      const res = await start({ email: newEmail(), turnstileToken: 'good-token' });
      expect(res.status).toBe(503);
      expect(await json(res)).toEqual({ code: 'captcha_unavailable' });
      // Nothing secret in the log line.
      for (const args of log.mock.calls) {
        expect(args.join(' ')).not.toMatch(/good-token|test-turnstile-secret/);
      }
      vi.restoreAllMocks();
    }
    expect(mail.sent).toHaveLength(0);
  });

  it('does not ask for a token on { link: true }: the signed cookie already proves Discord', async () => {
    // An account with this e-mail (Turnstile off for the setup of the test).
    const email = newEmail();
    const first = await send('/api/auth/email/start', { method: 'POST', body: { email } });
    expect(first.status).toBe(202);
    expect((await verify(mail.lastToken())).status).toBe(303);

    // mockDiscord fails on any other fetch, so siteverify is never called.
    const { res } = await discordLogin(discordUser({ email, verified: true }));
    const link = setCookies(res)['__Host-ol_link']?.value ?? '';
    const linked = await start({ link: true }, { cookies: { '__Host-ol_link': link } });
    expect(linked.status).toBe(202);
    expect(mail.sent.at(-1)?.to).toBe(email);
  });
});
