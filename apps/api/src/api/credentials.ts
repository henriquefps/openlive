// SPDX-License-Identifier: AGPL-3.0-only
import { Hono } from 'hono';
import { z } from 'zod';
import { appOrigin } from '../auth/origin';
import {
  type CredentialName,
  readStoredCredentials,
  saveStoredCredentials,
} from '../credentials/store';
import { ApiError } from '../errors';
import { accessToken, parsePushConfig, type PushConfigProblem } from '../push/fcm';
import { platformAdmin } from './admin';
import { type AppEnv, body } from './context';

// The first-run onboarding's provider screen (ADR 0058): what a Deploy to Cloudflare button
// instance could not get at deploy time. The platform admin pastes a Cloudflare API token; the
// Worker creates the Realtime SFU app, the TURN key and a Turnstile widget for its own hostname
// and stores their ids and secrets sealed in D1 (credentials/store.ts). The token itself is used
// for this request only and never stored. An optional, separate analytics token (Account
// Analytics: Read) is stored for the usage cron and the limits monitor, and the login providers
// (Resend, Discord) can be pasted here too. Anything the Worker already has as a secret is kept.

export const credentials = new Hono<AppEnv>();

export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT_MS = 10_000;

export type CredentialItem =
  'sfu' | 'turn' | 'turnstile' | 'analytics' | 'email' | 'discord' | 'push';

/** The names behind each item; the first one decides whether the item is set. */
const ITEM_NAMES: Record<CredentialItem, CredentialName[]> = {
  sfu: ['REALTIME_APP_ID', 'REALTIME_APP_TOKEN'],
  turn: ['TURN_KEY_ID', 'TURN_KEY_TOKEN'],
  turnstile: ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'],
  analytics: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
  email: ['RESEND_API_KEY', 'EMAIL_FROM'],
  discord: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'],
  push: ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_GOOGLE_SERVICES'],
};
const ITEMS = Object.keys(ITEM_NAMES) as CredentialItem[];

/** `auth_failed`: Cloudflare (or, for `push`, Google) refused the credential. */
export type ProvisionCode =
  'auth_failed' | 'unreachable' | 'unexpected_response' | 'account_ambiguous' | PushConfigProblem;

export interface ItemResult {
  id: CredentialItem;
  outcome: 'created' | 'kept' | 'saved' | 'removed' | 'failed';
  code?: ProvisionCode;
}

const has = (env: Env, name: CredentialName) => (env[name] ?? '').trim() !== '';

/**
 * GET /api/admin/credentials: whether this instance can store credentials (`state`), and for
 * each item where its value comes from: `env` (a Worker secret, never changed here), `stored`
 * (D1) or `none`. Never a value.
 */
credentials.get('/admin/credentials', async (c) => {
  await platformAdmin(c, 'platform.settings.update', {});
  const { state, values } = await readStoredCredentials(c.env);
  const origin = appOrigin(c.req.raw, c.env);
  const items = Object.fromEntries(
    ITEMS.map((id) => {
      const first = ITEM_NAMES[id][0] as CredentialName;
      const source = !has(c.env, first)
        ? 'none'
        : values[first] === c.env[first]
          ? 'stored'
          : 'env';
      return [id, source];
    }),
  );
  return c.json({
    state,
    items,
    origin,
    discordRedirect: origin ? `${origin}/api/auth/discord/callback` : null,
  });
});

const secretText = z.string().trim().min(1).max(512);
const fileText = z.string().trim().min(1).max(16_384);

const credentialsInput = z.strictObject({
  /** Used for this request only: creates what is missing of sfu, turn and turnstile. */
  cloudflare: z
    .strictObject({
      token: secretText,
      accountId: z
        .string()
        .regex(/^[0-9a-f]{32}$/)
        .optional(),
    })
    .optional(),
  /** Stored. null removes it. */
  analytics: z
    .strictObject({
      token: secretText,
      accountId: z
        .string()
        .regex(/^[0-9a-f]{32}$/)
        .optional(),
    })
    .nullable()
    .optional(),
  resend: z
    .strictObject({ apiKey: secretText, from: z.string().trim().min(3).max(256) })
    .nullable()
    .optional(),
  discord: z
    .strictObject({ clientId: z.string().regex(/^\d{5,32}$/), clientSecret: secretText })
    .nullable()
    .optional(),
  /** The contents of the two files from the Firebase console (ADR 0063). null removes them. */
  firebase: z
    .strictObject({ serviceAccount: fileText, googleServices: fileText })
    .nullable()
    .optional(),
});

type CfAnswer<T> = { ok: true; result: T } | { ok: false; code: ProvisionCode };

/** One Cloudflare API call. Only codes come back: never a body, which may hold a secret. */
async function cfApi<T>(
  token: string,
  method: 'GET' | 'POST',
  path: string,
  payload?: unknown,
): Promise<CfAnswer<T>> {
  let res: Response;
  try {
    res = await fetch(`${CLOUDFLARE_API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  const data = (await res.json().catch(() => null)) as { success?: boolean; result?: T } | null;
  if (res.ok && data?.success && data.result !== undefined)
    return { ok: true, result: data.result };
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'auth_failed' };
  if (res.status >= 500) return { ok: false, code: 'unreachable' };
  console.error(`cloudflare api ${method} ${path.replace(/[0-9a-f]{32}/g, ':id')}: ${res.status}`);
  return { ok: false, code: 'unexpected_response' };
}

/** The account the token works on: the given one, else its only account. */
async function accountOf(token: string, given: string | undefined): Promise<CfAnswer<string>> {
  if (given) return { ok: true, result: given };
  const accounts = await cfApi<{ id: string }[]>(token, 'GET', '/accounts?per_page=50');
  if (!accounts.ok) return accounts;
  const [only, ...more] = accounts.result;
  if (!only || more.length > 0) return { ok: false, code: 'account_ambiguous' };
  return { ok: true, result: only.id };
}

/**
 * PUT /api/admin/credentials { cloudflare?, analytics?, resend?, discord?, firebase? }: creates and stores
 * what is asked, and answers one result per item touched. A Worker secret is never overridden:
 * an item set in env is `kept` and nothing is created or stored for it.
 */
credentials.put('/admin/credentials', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const input = await body(c, credentialsInput);
  const env = c.env;
  const { state, values } = await readStoredCredentials(env);
  if (state === 'key_missing') throw new ApiError(503, 'credentials_key_missing');

  const patch: Partial<Record<CredentialName, string | null>> = {};
  const results: ItemResult[] = [];
  const isSet = (id: CredentialItem) => has(env, ITEM_NAMES[id][0] as CredentialName);
  /** Set by a Worker secret, not by what is stored: never replaced from here. */
  const fromEnv = (id: CredentialItem) => {
    const first = ITEM_NAMES[id][0] as CredentialName;
    return has(env, first) && values[first] !== env[first];
  };
  const fail = (id: CredentialItem, code: ProvisionCode) =>
    results.push({ id, outcome: 'failed', code });

  // The address the instance answers on now becomes its APP_ORIGIN (Turnstile and Discord are
  // tied to it); a Worker var wins, as everywhere.
  const origin = appOrigin(c.req.raw, env);
  if (origin && !has(env, 'APP_ORIGIN')) patch.APP_ORIGIN = origin;

  if (input.cloudflare) {
    const { token } = input.cloudflare;
    const account = await accountOf(token, input.cloudflare.accountId);
    if (!account.ok) {
      for (const id of ['sfu', 'turn', 'turnstile'] as const) {
        if (isSet(id)) results.push({ id, outcome: 'kept' });
        else fail(id, account.code);
      }
    } else {
      const base = `/accounts/${account.result}`;
      const host = new URL(c.req.url).hostname;
      const name = `Openlive ${host}`;
      if (isSet('sfu')) results.push({ id: 'sfu', outcome: 'kept' });
      else {
        const app = await cfApi<{ uid?: string; secret?: string }>(
          token,
          'POST',
          `${base}/calls/apps`,
          {
            name,
          },
        );
        if (app.ok && app.result.uid && app.result.secret) {
          patch.REALTIME_APP_ID = app.result.uid;
          patch.REALTIME_APP_TOKEN = app.result.secret;
          results.push({ id: 'sfu', outcome: 'created' });
        } else fail('sfu', app.ok ? 'unexpected_response' : app.code);
      }
      if (isSet('turn')) results.push({ id: 'turn', outcome: 'kept' });
      else {
        const key = await cfApi<{ uid?: string; key?: string; secret?: string }>(
          token,
          'POST',
          `${base}/calls/turn_keys`,
          { name },
        );
        // The API reference names the token `key`; the API answered `secret` (2026-12-19).
        const keyToken = key.ok ? (key.result.secret ?? key.result.key) : undefined;
        if (key.ok && key.result.uid && keyToken) {
          patch.TURN_KEY_ID = key.result.uid;
          patch.TURN_KEY_TOKEN = keyToken;
          results.push({ id: 'turn', outcome: 'created' });
        } else fail('turn', key.ok ? 'unexpected_response' : key.code);
      }
      if (isSet('turnstile')) results.push({ id: 'turnstile', outcome: 'kept' });
      else {
        const widget = await cfApi<{ sitekey?: string; secret?: string }>(
          token,
          'POST',
          `${base}/challenges/widgets`,
          { name, domains: [host], mode: 'managed' },
        );
        if (widget.ok && widget.result.sitekey && widget.result.secret) {
          patch.TURNSTILE_SITE_KEY = widget.result.sitekey;
          patch.TURNSTILE_SECRET_KEY = widget.result.secret;
          results.push({ id: 'turnstile', outcome: 'created' });
        } else fail('turnstile', widget.ok ? 'unexpected_response' : widget.code);
      }
    }
  }

  if (input.analytics !== undefined) {
    if (fromEnv('analytics')) results.push({ id: 'analytics', outcome: 'kept' });
    else if (input.analytics === null) {
      patch.CLOUDFLARE_API_TOKEN = null;
      patch.CLOUDFLARE_ACCOUNT_ID = null;
      results.push({ id: 'analytics', outcome: 'removed' });
    } else {
      const account = await accountOf(
        input.analytics.token,
        input.analytics.accountId ?? input.cloudflare?.accountId,
      );
      if (account.ok) {
        patch.CLOUDFLARE_API_TOKEN = input.analytics.token;
        patch.CLOUDFLARE_ACCOUNT_ID = account.result;
        results.push({ id: 'analytics', outcome: 'saved' });
      } else fail('analytics', account.code);
    }
  }

  const plain = (
    id: 'email' | 'discord',
    value: [string, string] | null | undefined,
    names: [CredentialName, CredentialName],
  ) => {
    if (value === undefined) return;
    if (fromEnv(id)) return results.push({ id, outcome: 'kept' });
    patch[names[0]] = value?.[0] ?? null;
    patch[names[1]] = value?.[1] ?? null;
    results.push({ id, outcome: value ? 'saved' : 'removed' });
  };
  plain('email', input.resend && [input.resend.apiKey, input.resend.from], [
    'RESEND_API_KEY',
    'EMAIL_FROM',
  ]);
  plain('discord', input.discord && [input.discord.clientId, input.discord.clientSecret], [
    'DISCORD_CLIENT_ID',
    'DISCORD_CLIENT_SECRET',
  ]);

  if (input.firebase !== undefined) {
    if (fromEnv('push')) results.push({ id: 'push', outcome: 'kept' });
    else if (input.firebase === null) {
      patch.FIREBASE_SERVICE_ACCOUNT = null;
      patch.FIREBASE_GOOGLE_SERVICES = null;
      results.push({ id: 'push', outcome: 'removed' });
    } else {
      const { serviceAccount, googleServices } = input.firebase;
      const config = parsePushConfig(serviceAccount, googleServices);
      // Google has to accept the key before it is kept.
      const access = typeof config === 'string' ? null : await accessToken(config);
      if (typeof config === 'string') fail('push', config);
      else if (access && !access.ok) fail('push', access.code);
      else {
        patch.FIREBASE_SERVICE_ACCOUNT = serviceAccount;
        patch.FIREBASE_GOOGLE_SERVICES = googleServices;
        results.push({ id: 'push', outcome: 'saved' });
      }
    }
  }

  // Saved even when a step failed, so what was created is never lost (its secret is shown once).
  if (Object.keys(patch).length > 0) await saveStoredCredentials(env, patch, user.id, Date.now());
  return c.json({ results });
});
