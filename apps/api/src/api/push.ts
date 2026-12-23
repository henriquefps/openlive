// SPDX-License-Identifier: AGPL-3.0-only
import { Hono } from 'hono';
import { z } from 'zod';
import { EMAIL_LOCALES } from '../auth/email';
import { getSpace } from '../db/spaces';
import { newId, sha256Hex } from '../db/util';
import { ApiError } from '../errors';
import { accessToken, pushConfig } from '../push/fcm';
import { PUSH_BATCH, sendBatch } from '../push/notify';
import { ensureWebPushKeys } from '../push/web';
import { roomAccess } from '../room/access';
import { platformAdmin } from './admin';
import { limit, requireApp } from './app';
import { type AppEnv, authenticate, body, type Ctx } from './context';

// Push notifications of the Android app, through the instance's own Firebase project (ADR 0063,
// docs/PROTOCOL.md 11.8): the app registers its device here and, when a message with ids arrives,
// reads here what to say. Web Push to browsers
// is at the end.

export const push = new Hono<AppEnv>();

const KEY = /^olp_[A-Za-z0-9_-]{43}$/;

const deviceInput = z.object({
  projectId: z.string().min(1).max(64),
  token: z.string().min(1).max(4096),
  /** Made by the phone; reads its notices and nothing else. */
  key: z.string().regex(KEY),
  mentions: z.boolean(),
  streams: z.boolean(),
});

/**
 * GET /api/push (app token): `firebase`, the public settings to register with, or null when this
 * instance sends no notifications; `device`, the registration this app has here, or null.
 */
push.get('/push', async (c) => {
  const { appTokenId } = await requireApp(c);
  const device = await c.env.DB.prepare('SELECT id FROM push_devices WHERE app_token_id = ?')
    .bind(appTokenId)
    .first<{ id: string }>();
  return c.json({ firebase: pushConfig(c.env)?.settings ?? null, device });
});

/** PUT /api/push/device (app token): registers this phone, or changes what it is told about. */
push.put('/push/device', async (c) => {
  const { userId, appTokenId } = await requireApp(c);
  const input = await body(c, deviceInput);
  const db = c.env.DB;
  const [, row] = await db.batch<{ id: string }>([
    // The same phone after signing in again: Google gives it the same token.
    db
      .prepare('DELETE FROM push_devices WHERE token = ? AND app_token_id != ?')
      .bind(input.token, appTokenId),
    db
      .prepare(
        `INSERT INTO push_devices
           (id, app_token_id, user_id, project_id, token, key_hash, mentions, streams, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT (app_token_id) DO UPDATE SET project_id = ?4, token = ?5, key_hash = ?6,
           mentions = ?7, streams = ?8, updated_at = ?9
         RETURNING id`,
      )
      .bind(
        newId('pd'),
        appTokenId,
        userId,
        input.projectId,
        input.token,
        await sha256Hex(input.key),
        Number(input.mentions),
        Number(input.streams),
        Date.now(),
      ),
  ]);
  return c.json({ id: row?.results[0]?.id });
});

/** DELETE /api/push/device (app token): no more notifications to this phone. */
push.delete('/push/device', async (c) => {
  const { appTokenId } = await requireApp(c);
  await c.env.DB.prepare('DELETE FROM push_devices WHERE app_token_id = ?').bind(appTokenId).run();
  return c.body(null, 204);
});

const noticeQuery = z.object({
  kind: z.enum(['mention', 'stream', 'test']),
  roomId: z.string().max(64),
  ref: z.string().max(64),
});

/**
 * GET /api/push/notice?kind=&roomId=&ref= (`Authorization: Bearer <the device's key>`): the words
 * of a notification, or `{ notice: null }` when there is nothing left to show (the stream ended,
 * the message is gone, the room is closed to this person). 401: the key opens nothing any more.
 */
push.get('/push/notice', async (c) => {
  const key = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1] ?? '';
  const now = Date.now();
  const db = c.env.DB;
  const device = KEY.test(key)
    ? await db
        .prepare(
          `SELECT d.user_id FROM push_devices d
           JOIN app_tokens t ON t.id = d.app_token_id AND t.revoked_at IS NULL AND t.expires_at > ?
           WHERE d.key_hash = ?`,
        )
        .bind(now, await sha256Hex(key))
        .first<{ user_id: string }>()
    : null;
  if (!device) throw new ApiError(401, 'unauthenticated');
  const query = noticeQuery.safeParse(c.req.query());
  if (!query.success) throw new ApiError(400, 'invalid_message', { path: '' });
  c.header('Cache-Control', 'no-store');
  const { kind, roomId, ref } = query.data;
  if (kind === 'test') return c.json({ notice: { kind } });

  const access = await roomAccess(db, roomId, device.user_id, now);
  if (!access.ok) return c.json({ notice: null });
  const { room } = access.context;
  const about =
    kind === 'stream'
      ? await db
          .prepare(
            `SELECT u.display_name AS userName FROM stream_starts s JOIN users u ON u.id = s.user_id
             WHERE s.stream_id = ? AND s.room_id = ? AND s.ended_at IS NULL`,
          )
          .bind(ref, roomId)
          .first<{ userName: string }>()
      : await c.env.ROOM.get(c.env.ROOM.idFromName(roomId)).chatMention(ref, device.user_id);
  if (!about) return c.json({ notice: null });
  const space = await getSpace(db, room.spaceId);
  return c.json({
    notice: { kind, roomName: room.name, spaceName: space?.name ?? '', ...about },
  });
});

// Web Push to this browser (ADR 0066, docs/PROTOCOL.md 11.10).

const browserInput = z.object({
  endpoint: z
    .url({ protocol: /^https$/, hostname: z.regexes.domain })
    .max(2048)
    .refine((url) => !new URL(url).port && !new URL(url).username),
  keys: z.object({
    // An uncompressed P-256 point and 16 bytes.
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
  mentions: z.boolean(),
  streams: z.boolean(),
  locale: z.enum(EMAIL_LOCALES),
});

/** The caller's browser session; 403 for the app and helpers. A renewed one's old id still counts. */
async function requireBrowser(c: Ctx): Promise<{ userId: string; sessionId: string }> {
  const { user, sessionId } = await authenticate(c);
  if (!sessionId) throw new ApiError(403, 'forbidden');
  const current = await c.env.DB.prepare(
    'SELECT coalesce(replaced_by, id) AS id FROM sessions WHERE id = ?',
  )
    .bind(sessionId)
    .first<string>('id');
  return { userId: user.id, sessionId: current ?? sessionId };
}

/**
 * GET /api/push/web (browser session): `publicKey`, the key to subscribe with (made on the first
 * call), or null when this instance cannot keep one; `browser`, what this session registered.
 */
push.get('/push/web', async (c) => {
  const { sessionId } = await requireBrowser(c);
  const keys = await ensureWebPushKeys(c.env);
  const row = await c.env.DB.prepare(
    'SELECT endpoint, mentions, streams, locale FROM push_browsers WHERE session_id = ?',
  )
    .bind(sessionId)
    .first<{ endpoint: string; mentions: number; streams: number; locale: string }>();
  return c.json({
    publicKey: keys?.publicKey ?? null,
    browser: row && { ...row, mentions: row.mentions === 1, streams: row.streams === 1 },
  });
});

/** PUT /api/push/web (browser session): registers this browser, or changes what it is told. */
push.put('/push/web', async (c) => {
  const { userId, sessionId } = await requireBrowser(c);
  await limit(c, `push_web:${userId}`, { max: 60, windowMs: 10 * 60 * 1000 });
  const input = await body(c, browserInput);
  const db = c.env.DB;
  await db.batch([
    // Also another account's, or an earlier session's, in this same browser.
    db
      .prepare('DELETE FROM push_browsers WHERE session_id = ? OR endpoint = ?')
      .bind(sessionId, input.endpoint),
    db
      .prepare(
        `INSERT INTO push_browsers
           (endpoint, session_id, user_id, p256dh, auth, mentions, streams, locale, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        input.endpoint,
        sessionId,
        userId,
        input.keys.p256dh,
        input.keys.auth,
        Number(input.mentions),
        Number(input.streams),
        input.locale,
        Date.now(),
      ),
  ]);
  return c.body(null, 204);
});

/** DELETE /api/push/web (browser session): no more notifications to this browser. */
push.delete('/push/web', async (c) => {
  const { sessionId } = await requireBrowser(c);
  await c.env.DB.prepare('DELETE FROM push_browsers WHERE session_id = ?').bind(sessionId).run();
  return c.body(null, 204);
});

/**
 * POST /api/admin/push/test: a test notification to the caller's own phones. `devices`: how many
 * are registered; `sent`: how many Google accepted; `code` when the project could not be used.
 */
push.post('/admin/push/test', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  await limit(c, `push_test:${user.id}`, { max: 10, windowMs: 10 * 60 * 1000 });
  const config = pushConfig(c.env);
  if (!config) return c.json({ devices: 0, sent: 0, code: 'not_configured' });
  const { projectId } = config.settings;
  const { results } = await c.env.DB.prepare(
    `SELECT d.id, d.token FROM push_devices d
     JOIN app_tokens t ON t.id = d.app_token_id AND t.revoked_at IS NULL AND t.expires_at > ?
     WHERE d.user_id = ? AND d.project_id = ? LIMIT ?`,
  )
    .bind(Date.now(), user.id, projectId, PUSH_BATCH)
    .all<{ id: string; token: string }>();
  if (results.length === 0) return c.json({ devices: 0, sent: 0 });
  const access = await accessToken(config);
  if (!access.ok) return c.json({ devices: results.length, sent: 0, code: access.code });
  const sent = await sendBatch(c.env.DB, {
    projectId,
    bearer: access.token,
    messages: results.map((d) => ({ token: d.token, data: { device: d.id, kind: 'test' } })),
  });
  return c.json({ devices: results.length, sent });
});
