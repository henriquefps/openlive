// SPDX-License-Identifier: AGPL-3.0-only

// Cloudflare Turnstile on the magic-link form, optional per instance: on when both keys are set
// (the setup creates the widget for the instance's domain). The token and the secret are never
// logged.

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5000;

export interface TurnstileKeys {
  siteKey: string;
  secret: string;
}

/** Both keys, or null: Turnstile is off and the login works as without it. */
export function turnstileKeys(env: Env): TurnstileKeys | null {
  const { TURNSTILE_SITE_KEY: siteKey, TURNSTILE_SECRET_KEY: secret } = env;
  return siteKey && secret ? { siteKey, secret } : null;
}

/**
 * Asks siteverify about a token. `unavailable` when Cloudflare could not answer (network, 5xx,
 * its own internal error), which the caller refuses too: fail closed.
 */
export async function verifyTurnstile(
  secret: string,
  token: string,
  ip: string | null,
): Promise<'ok' | 'failed' | 'unavailable'> {
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);
  let res: Response;
  try {
    res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('turnstile siteverify failed:', err instanceof Error ? err.name : 'unknown');
    return 'unavailable';
  }
  if (!res.ok) {
    console.error('turnstile siteverify failed: HTTP', res.status);
    return 'unavailable';
  }
  const body = (await res.json().catch(() => null)) as {
    success?: unknown;
    'error-codes'?: unknown;
  } | null;
  if (body?.success === true) return 'ok';
  const codes = Array.isArray(body?.['error-codes']) ? body['error-codes'] : [];
  return body && !codes.includes('internal-error') ? 'failed' : 'unavailable';
}
