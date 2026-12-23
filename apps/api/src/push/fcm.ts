// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';

// Firebase Cloud Messaging with the instance's own project (ADR 0063): the two files its admin
// takes from the Firebase console, Google's access token, and one message to one device. What goes
// to Google is ids only (PushData); the app reads the words from the instance.

/** The app's Android package; the project must have an Android app with this name. */
export const APP_PACKAGE = 'dev.hfps.openlive';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;

/** What the app needs to register with the project. Public by design: it ships inside apps. */
export interface FirebaseSettings {
  projectId: string;
  appId: string;
  apiKey: string;
  senderId: string;
}

interface ServiceAccount {
  projectId: string;
  email: string;
  privateKey: string;
}

export interface PushConfig {
  account: ServiceAccount;
  settings: FirebaseSettings;
}

export type PushConfigProblem =
  'service_account_invalid' | 'google_services_invalid' | 'project_mismatch';

const text = z.string().min(1).max(4096);
const serviceAccountFile = z.object({
  type: z.literal('service_account'),
  project_id: z.string().regex(/^[a-z0-9.:-]{1,64}$/),
  client_email: text,
  private_key: text.includes('PRIVATE KEY'),
});
const googleServicesFile = z.object({
  project_info: z.object({ project_id: text, project_number: z.string().regex(/^\d{1,32}$/) }),
  client: z.array(
    z.object({
      client_info: z.object({
        mobilesdk_app_id: text,
        android_client_info: z.object({ package_name: text }).optional(),
      }),
      api_key: z.array(z.object({ current_key: text })),
    }),
  ),
});

function parsed<S extends z.ZodType>(schema: S, json: string): z.output<S> | null {
  try {
    return schema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}

/** Reads the service account key and google-services.json, or says which one is wrong. */
export function parsePushConfig(
  serviceAccount: string,
  googleServices: string,
): PushConfig | PushConfigProblem {
  const account = parsed(serviceAccountFile, serviceAccount);
  if (!account) return 'service_account_invalid';
  const services = parsed(googleServicesFile, googleServices);
  const client = services?.client.find(
    (c) => c.client_info.android_client_info?.package_name === APP_PACKAGE,
  );
  const apiKey = client?.api_key[0]?.current_key;
  if (!services || !client || !apiKey) return 'google_services_invalid';
  if (services.project_info.project_id !== account.project_id) return 'project_mismatch';
  return {
    account: {
      projectId: account.project_id,
      email: account.client_email,
      privateKey: account.private_key,
    },
    settings: {
      projectId: account.project_id,
      appId: client.client_info.mobilesdk_app_id,
      apiKey,
      senderId: services.project_info.project_number,
    },
  };
}

/** The instance's Firebase project, or null: no push. */
export function pushConfig(env: Env): PushConfig | null {
  if (!env.FIREBASE_SERVICE_ACCOUNT?.trim() || !env.FIREBASE_GOOGLE_SERVICES?.trim()) return null;
  const config = parsePushConfig(env.FIREBASE_SERVICE_ACCOUNT, env.FIREBASE_GOOGLE_SERVICES);
  if (typeof config !== 'string') return config;
  console.error(`push is off: ${config}`);
  return null;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const encoded = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** The JWT a service account trades for an access token (RFC 7523). Throws on a bad key. */
async function assertion(account: ServiceAccount, now: number): Promise<string> {
  const der = Uint8Array.from(
    atob(account.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')),
    (ch) => ch.charCodeAt(0),
  );
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', der, algorithm, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const unsigned = `${encoded({ alg: 'RS256', typ: 'JWT' })}.${encoded({
    iss: account.email,
    scope: FCM_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat,
    exp: iat + 3600,
  })}`;
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}

export type AccessToken =
  | { ok: true; token: string }
  /** `auth_failed`: Google refused the key (deleted, or not a key at all). */
  | { ok: false; code: 'auth_failed' | 'unreachable' };

// Per isolate; Google's tokens last an hour.
let cache: { privateKey: string; token: string; until: number } | null = null;

/** Between tests. */
export function forgetAccessToken(): void {
  cache = null;
}

export async function accessToken({ account }: PushConfig, now = Date.now()): Promise<AccessToken> {
  if (cache && cache.privateKey === account.privateKey && now < cache.until) {
    return { ok: true, token: cache.token };
  }
  let jwt: string;
  try {
    jwt = await assertion(account, now);
  } catch {
    return { ok: false, code: 'auth_failed' };
  }
  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 500) return { ok: false, code: 'unreachable' };
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!res.ok || !body.access_token) return { ok: false, code: 'auth_failed' };
    // Five minutes early, so a batch never starts with a token about to end.
    const until = now + ((body.expires_in ?? 3600) - 300) * 1000;
    cache = { privateKey: account.privateKey, token: body.access_token, until };
    return { ok: true, token: body.access_token };
  } catch {
    return { ok: false, code: 'unreachable' };
  }
}

export type PushKind = 'mention' | 'stream' | 'test';

/** All that Google sees of a notification, besides the device's token: opaque ids. */
export interface PushData {
  /** push_devices.id: tells the phone which of its servers this is. */
  device: string;
  kind: PushKind;
  space?: string;
  room?: string;
  /** The chat message or the stream. */
  ref?: string;
}

/** How long Google keeps a message for a phone that is off: a day-old mention still matters. */
export const TTL_S: Record<PushKind, number> = {
  mention: 24 * 3600,
  stream: 15 * 60,
  test: 5 * 60,
};

/** `dead`: the token will never work again. */
export type SendResult = 'sent' | 'dead' | 'failed';

export async function sendMessage(
  projectId: string,
  bearer: string,
  token: string,
  data: PushData,
): Promise<SendResult> {
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: { token, data, android: { priority: 'HIGH', ttl: `${TTL_S[data.kind]}s` } },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      await res.body?.cancel();
      return 'sent';
    }
    const answer = await res.text();
    // The device's token never goes to the logs; Google's error code does.
    const code = /"errorCode":\s*"([A-Z_]+)"/.exec(answer)?.[1] ?? '';
    if (code === 'UNREGISTERED' || code === 'SENDER_ID_MISMATCH') return 'dead';
    if (code === 'INVALID_ARGUMENT' && /registration token/i.test(answer)) return 'dead';
    console.error(`push refused: ${res.status} ${code}`);
    return 'failed';
  } catch {
    return 'failed';
  }
}
