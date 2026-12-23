// SPDX-License-Identifier: AGPL-3.0-only
import type { MiddlewareHandler } from 'hono';

// Provider credentials stored in D1 by the first-run onboarding (ADR 0058): what a Deploy to
// Cloudflare button instance cannot get as Worker secrets at deploy time (the Realtime app, the
// TURN key, the Turnstile widget, the login providers). One platform_settings row holds them,
// sealed with AES-GCM under a key derived from the CREDENTIALS_KEY Worker secret, which is
// never stored in D1. Worker secrets and vars always win: an instance made by `pnpm run setup`
// has no CREDENTIALS_KEY, so nothing here even reads D1 for it.

/** platform_settings key of the sealed credentials. */
export const CREDENTIALS_SETTING = 'credentials';

/**
 * The names that may be stored, in groups that only apply together: a group is taken from D1
 * only when none of its names is set in the Worker's env, so a pair is never half env, half D1.
 */
export const CREDENTIAL_GROUPS = [
  ['REALTIME_APP_ID', 'REALTIME_APP_TOKEN'],
  ['TURN_KEY_ID', 'TURN_KEY_TOKEN'],
  ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'],
  ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'],
  ['RESEND_API_KEY', 'EMAIL_FROM'],
  ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
  ['APP_ORIGIN'],
  ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_GOOGLE_SERVICES'],
] as const;

export type CredentialName = (typeof CREDENTIAL_GROUPS)[number][number];
export type StoredCredentials = Partial<Record<CredentialName, string>>;

const NAMES = new Set<string>(CREDENTIAL_GROUPS.flat());
const encoder = new TextEncoder();
/** What a value is for: a sealed value only opens under the label it was sealed with. */
const labelOf = (setting: string) => encoder.encode(`openlive:${setting}:v1`);

export class CredentialsKeyMissing extends Error {}

async function aesKey(secret: string, label: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: label },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));

/** Seals `text` as `{ v, iv, data }` JSON under a Worker secret. */
export async function seal(secret: string, setting: string, text: string): Promise<string> {
  const label = labelOf(setting);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: label },
    await aesKey(secret, label),
    encoder.encode(text),
  );
  return JSON.stringify({ v: 1, iv: toBase64(iv), data: toBase64(new Uint8Array(data)) });
}

/** Opens a sealed value. Throws on a wrong key and on any tampering. */
export async function unseal(secret: string, setting: string, sealed: string): Promise<string> {
  const label = labelOf(setting);
  const { iv, data } = JSON.parse(sealed) as { iv: string; data: string };
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv), additionalData: label },
    await aesKey(secret, label),
    fromBase64(data),
  );
  return new TextDecoder().decode(plain);
}

/** Seals the credentials. Throws without a key: never stored in the clear. */
export async function sealCredentials(
  secret: string | undefined,
  values: StoredCredentials,
): Promise<string> {
  if (!secret?.trim()) throw new CredentialsKeyMissing();
  return seal(secret, CREDENTIALS_SETTING, JSON.stringify(values));
}

/** Opens sealed credentials. Throws on a missing or wrong key and on any tampering. */
export async function openCredentials(
  secret: string | undefined,
  sealed: string,
): Promise<StoredCredentials> {
  if (!secret?.trim()) throw new CredentialsKeyMissing();
  const parsed = JSON.parse(await unseal(secret, CREDENTIALS_SETTING, sealed)) as Record<
    string,
    unknown
  >;
  const out: StoredCredentials = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (NAMES.has(k) && typeof v === 'string' && v) out[k as CredentialName] = v;
  }
  return out;
}

export type StoreState = 'empty' | 'ok' | 'key_missing' | 'unreadable';

/** The stored values and whether they could be read. Never throws. */
export async function readStoredCredentials(
  env: Env,
): Promise<{ state: StoreState; values: StoredCredentials }> {
  const row = await env.DB.prepare('SELECT value_json FROM platform_settings WHERE key = ?')
    .bind(CREDENTIALS_SETTING)
    .first<{ value_json: string }>();
  if (!row) return { state: env.CREDENTIALS_KEY?.trim() ? 'empty' : 'key_missing', values: {} };
  if (!env.CREDENTIALS_KEY?.trim()) return { state: 'key_missing', values: {} };
  try {
    return { state: 'ok', values: await openCredentials(env.CREDENTIALS_KEY, row.value_json) };
  } catch {
    return { state: 'unreadable', values: {} };
  }
}

// Per isolate. Only a found set is cached, so a fresh instance sees its first save at once;
// another isolate sees a change within 10 s.
const CACHE_MS = 10_000;
let cache: { at: number; values: StoredCredentials } | null = null;

/** Drops the isolate's copy (after a save, and between tests). */
export function forgetStoredCredentials(): void {
  cache = null;
}

const isSet = (v: unknown) => typeof v === 'string' && v.trim() !== '';

/** `env` with the stored groups none of whose names env sets. */
export function mergeCredentials<E extends Env>(env: E, stored: StoredCredentials): E {
  const out: Record<string, unknown> = { ...(env as object) };
  for (const group of CREDENTIAL_GROUPS) {
    if (group.some((name) => isSet(env[name]))) continue;
    for (const name of group) if (stored[name]) out[name] = stored[name];
  }
  return out as E;
}

/**
 * The env every handler sees: the Worker's own secrets and vars, plus the stored credentials it
 * lacks. Without CREDENTIALS_KEY it is `env` itself, untouched and without a D1 read.
 */
export async function withStoredCredentials<E extends Env>(env: E): Promise<E> {
  if (!env.CREDENTIALS_KEY?.trim()) return env;
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    try {
      const { state, values } = await readStoredCredentials(env);
      if (state === 'unreadable') console.error('stored credentials: cannot decrypt them');
      cache = Object.keys(values).length > 0 ? { at: Date.now(), values } : null;
      if (!cache) return env;
    } catch (err) {
      console.error('stored credentials: read failed', err instanceof Error ? err.name : '');
      return env;
    }
  }
  return mergeCredentials(env, cache.values);
}

/** Hono middleware: replaces c.env with withStoredCredentials(c.env). */
export const storedCredentials: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  c.env = await withStoredCredentials(c.env);
  await next();
};

/**
 * Writes `patch` over what is stored (null removes a name). A row that cannot be read (the key
 * changed) is replaced. Throws CredentialsKeyMissing without a key.
 */
export async function saveStoredCredentials(
  env: Env,
  patch: Partial<Record<CredentialName, string | null>>,
  actorId: string,
  now: number,
): Promise<StoredCredentials> {
  if (!env.CREDENTIALS_KEY?.trim()) throw new CredentialsKeyMissing();
  const { values } = await readStoredCredentials(env);
  const next = Object.fromEntries(
    Object.entries({ ...values, ...patch }).filter(([, value]) => value),
  ) as StoredCredentials;
  await env.DB.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  )
    .bind(CREDENTIALS_SETTING, await sealCredentials(env.CREDENTIALS_KEY, next), actorId, now)
    .run();
  forgetStoredCredentials();
  return next;
}
