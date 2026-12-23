// SPDX-License-Identifier: AGPL-3.0-only
import { base64url } from '../auth/crypto';
import { type EmailLocale } from '../auth/email';
import { configuredOrigins } from '../auth/origin';
import { seal, unseal } from '../credentials/store';
import type { PushEvent } from './notify';
import { type SendResult, TTL_S } from './fcm';

// Web Push (ADR 0066): the instance signs with a key pair of its own (VAPID, RFC 8292) and
// encrypts each message to one browser (RFC 8291, RFC 8188), so the browser's push service
// delivers it without an account and without reading it.

const TIMEOUT_MS = 10_000;
const encoder = new TextEncoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const SIGNING = { name: 'ECDSA', namedCurve: 'P-256' };

const bytesOf = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0));

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// --- The instance's keys ---

/** platform_settings key of the instance's key pair. */
const SETTING = 'web_push';

export interface WebPushKeys {
  /** What browsers subscribe with: the raw point, base64url. */
  publicKey: string;
  privateKey: JsonWebKey;
  /** The instance's address, which push services ask for as a contact. */
  subject: string | null;
}

const storedKeys = (db: D1Database) =>
  db
    .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
    .bind(SETTING)
    .first<string>('value_json');

/**
 * The instance's keys, or null when it has none yet or SESSION_SECRET, which seals them, changed.
 */
export async function webPushKeys(env: Env): Promise<WebPushKeys | null> {
  const secret = env.SESSION_SECRET?.trim();
  const stored = secret ? await storedKeys(env.DB) : null;
  if (!secret || !stored) return null;
  try {
    const { publicKey, sealed } = JSON.parse(stored) as { publicKey: string; sealed: string };
    const privateKey = JSON.parse(await unseal(secret, SETTING, sealed)) as JsonWebKey;
    const subject = [...configuredOrigins(env)].find((o) => o.startsWith('https:')) ?? null;
    return { publicKey, privateKey, subject };
  } catch {
    return null;
  }
}

/** The instance's keys, made the first time someone asks. Null only without a SESSION_SECRET. */
export async function ensureWebPushKeys(env: Env): Promise<WebPushKeys | null> {
  const keys = await webPushKeys(env);
  const secret = env.SESSION_SECRET?.trim();
  if (keys || !secret) return keys;
  const unreadable = await storedKeys(env.DB);
  const pair = (await crypto.subtle.generateKey(SIGNING, true, ['sign'])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const value = JSON.stringify({
    publicKey: base64url(raw),
    sealed: await seal(secret, SETTING, JSON.stringify(jwk)),
  });
  // Two requests at once: the first one's keys stay, and both answer with them.
  await env.DB.batch([
    // Subscriptions are tied to the keys they were made with; each browser subscribes again when
    // the app is next opened there.
    env.DB.prepare(
      `DELETE FROM push_browsers
       WHERE EXISTS (SELECT 1 FROM platform_settings WHERE key = ? AND value_json = ?)`,
    ).bind(SETTING, unreadable),
    env.DB.prepare(
      `INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (key) DO UPDATE SET value_json = ?2, updated_at = ?3 WHERE value_json = ?4`,
    ).bind(SETTING, value, Date.now(), unreadable),
  ]);
  return webPushKeys(env);
}

/** The Authorization header for one push service (RFC 8292). */
async function authorization(keys: WebPushKeys, audience: string, now: number): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGNING, false, ['sign']);
  const part = (value: object) => base64url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: audience,
    exp: Math.floor(now / 1000) + 12 * 3600,
    ...(keys.subject ? { sub: keys.subject } : {}),
  })}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(unsigned),
  );
  return `vapid t=${unsigned}.${base64url(signature)}, k=${keys.publicKey}`;
}

// --- The message ---

export interface BrowserKeys {
  /** The browser's public key and secret, base64url, as PushSubscription.toJSON() gives them. */
  p256dh: string;
  auth: string;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt, info };
  return new Uint8Array(await crypto.subtle.deriveBits(params, key, length * 8));
}

/** Bytes a record may hold: every push service takes 4096. */
const RECORD_SIZE = 4096;

/** Encrypts `text` to one browser (RFC 8291). `fixed` is for the standard's own example. */
export async function encrypt(
  text: string,
  browser: BrowserKeys,
  fixed?: { salt: Uint8Array; keys: CryptoKeyPair },
): Promise<Uint8Array> {
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const keys =
    fixed?.keys ?? ((await crypto.subtle.generateKey(EC, false, ['deriveBits'])) as CryptoKeyPair);
  const theirs = bytesOf(browser.p256dh);
  const ours = new Uint8Array(
    (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
  );
  const theirKey = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const shared = await crypto.subtle.deriveBits(
    // workers-types calls it $public; the runtime takes the standard name.
    { name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    keys.privateKey,
    256,
  );
  const info = concat(encoder.encode('WebPush: info\0'), theirs, ours);
  const ikm = await hkdf(bytesOf(browser.auth), new Uint8Array(shared), info, 32);
  const contentKey = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  // 2 marks the last (here the only) record.
  const record = concat(encoder.encode(text), new Uint8Array([2]));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, record);
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, size, new Uint8Array([ours.length]), ours, new Uint8Array(sealed));
}

/** What the service worker shows (apps/web/public/sw.js). */
export interface WebMessage {
  kind: PushEvent['kind'];
  title: string;
  body: string;
  /** Where a tap goes. */
  url: string;
  /** The chat message or the stream. */
  tag: string;
}

/** The Android app's words (apps/mobile, `push`). */
const TEXT = {
  en: {
    mention: (name: string, room: string) => `${name} in ${room}`,
    stream: (name: string) => `${name} is live`,
  },
  'pt-BR': {
    mention: (name: string, room: string) => `${name} em ${room}`,
    stream: (name: string) => `${name} está ao vivo`,
  },
} satisfies Record<EmailLocale, unknown>;

/** Characters of a chat message shown: more than any system does, well inside a record. */
const BODY_MAX = 300;

export function webMessage(
  event: PushEvent,
  about: { user: string; room: string; space: string; url: string },
  locale: EmailLocale,
): WebMessage {
  const words = TEXT[locale];
  const { kind, ref: tag } = event;
  return {
    kind,
    title: kind === 'mention' ? words.mention(about.user, about.room) : words.stream(about.user),
    body:
      kind === 'mention'
        ? [...(event.text ?? '')].slice(0, BODY_MAX).join('')
        : `${about.room}, ${about.space}`,
    url: about.url,
    tag,
  };
}

/** Sends one message to one browser. `authorizations` keeps a batch to one signature a service. */
export async function sendToBrowser(
  keys: WebPushKeys,
  browser: BrowserKeys & { endpoint: string },
  message: WebMessage,
  authorizations: Map<string, Promise<string>>,
): Promise<SendResult> {
  try {
    const { origin } = new URL(browser.endpoint);
    let signed = authorizations.get(origin);
    if (!signed) authorizations.set(origin, (signed = authorization(keys, origin, Date.now())));
    const res = await fetch(browser.endpoint, {
      method: 'POST',
      headers: {
        authorization: await signed,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(TTL_S[message.kind]),
        urgency: 'high',
      },
      body: await encrypt(JSON.stringify(message), browser),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      await res.body?.cancel();
      return 'sent';
    }
    // RFC 8030: the subscription expired or was removed.
    if (res.status === 404 || res.status === 410) {
      await res.body?.cancel();
      return 'dead';
    }
    // The address names one browser and never goes to the logs.
    console.error(`web push refused: ${origin} ${res.status} ${(await res.text()).slice(0, 200)}`);
    return 'failed';
  } catch (err) {
    console.error('web push failed', err instanceof Error ? err.message : '');
    return 'failed';
  }
}
