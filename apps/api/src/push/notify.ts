// SPDX-License-Identifier: AGPL-3.0-only
import { type Actor, can } from '../auth/can';
import type { Role, RoomVisibility } from '@openlive/protocol';
import { withStoredCredentials } from '../credentials/store';
import { ALL_CAPABILITIES } from '../room/capabilities';
import type { EmailLocale } from '../auth/email';
import type { UserHubDO } from '../do/user-hub';
import { accessToken, type PushData, type PushKind, pushConfig, sendMessage } from './fcm';
import {
  type BrowserKeys,
  sendToBrowser,
  type WebMessage,
  webMessage,
  type WebPushKeys,
  webPushKeys,
} from './web';

// Who gets a push for something that happened in a room, and the sending: to phones through the
// instance's Firebase project (ADR 0063) and to browsers through Web Push (ADR 0066), by the same
// rules. A message is one request to Google or to the browser's push service, and Workers Free
// allows 50 per invocation, so the room only picks the devices and hands them out in batches to
// user hubs, one invocation each. An event costs a few D1 reads and no Durable Object write.

/** Per invocation, under Workers Free's 50 subrequests with room for the clean-up in D1. */
export const PUSH_BATCH = 40;
/** A stream that starts again this soon is the same news. */
export const STREAM_AGAIN_MS = 10 * 60 * 1000;

export interface PushEvent {
  kind: Exclude<PushKind, 'test'>;
  spaceId: string;
  roomId: string;
  /** The chat message or the stream. */
  ref: string;
  /** Who wrote or streams: never told about it. */
  actorId: string;
  /** Only these people (mentions); everyone who can enter the room otherwise. */
  userIds?: string[];
  /** The words of the chat message (mentions): only browsers get them, encrypted. */
  text?: string;
  /** Who has the room on screen now: app token ids, and browsers as `browserViewer` names them. */
  viewing: string[];
}

/** A signed-in browser, by when it signed in: that outlives the renewals of its session. */
export const browserViewer = (userId: string, signedInAt: number): string =>
  `${userId}:${signedInAt}`;

export interface PushBatch {
  projectId: string;
  bearer: string;
  messages: { token: string; data: PushData }[];
}

export interface WebPushBatch {
  keys: WebPushKeys;
  messages: { browser: BrowserKeys & { endpoint: string }; message: WebMessage }[];
}

interface Phone {
  id: string;
  token: string;
}
interface Browser extends BrowserKeys {
  endpoint: string;
  locale: EmailLocale;
}

interface TargetRow {
  user_id: string;
  viewer: string;
  role: Role | null;
  banned_at: number | null;
  can_view: number | null;
  can_stream: number | null;
  access_expires_at: number | null;
  visibility: RoomVisibility;
  archived_at: number | null;
  expires_at: number | null;
}

/** Where each kind of device is registered, and the login that keeps it registered. */
const PHONES = {
  columns: 'd.id, d.token, t.id AS viewer',
  from: 'push_devices d JOIN app_tokens t ON t.id = d.app_token_id',
  only: 'AND d.project_id = ?2',
};
const BROWSERS = {
  columns: `d.endpoint, d.p256dh, d.auth, d.locale, d.user_id || ':' || t.created_at AS viewer`,
  from: 'push_browsers d JOIN sessions t ON t.id = d.session_id',
  only: '',
};

const TARGETS = (kind: PushEvent['kind'], devices: typeof PHONES) => `
SELECT ${devices.columns}, d.user_id, m.role, m.banned_at,
       a.can_view, a.can_stream, a.expires_at AS access_expires_at,
       r.visibility, r.archived_at, r.expires_at
FROM ${devices.from} AND t.revoked_at IS NULL AND t.expires_at > ?5
JOIN users u ON u.id = d.user_id AND u.deleted_at IS NULL AND u.banned_at IS NULL
JOIN rooms r ON r.id = ?1
JOIN spaces s ON s.id = r.space_id AND s.deleted_at IS NULL AND s.suspended_at IS NULL
LEFT JOIN space_members m ON m.space_id = r.space_id AND m.user_id = d.user_id
LEFT JOIN room_access a ON a.room_id = r.id AND a.user_id = d.user_id
WHERE d.user_id IN (${
  kind === 'mention'
    ? 'SELECT value FROM json_each(?4)'
    : `SELECT user_id FROM space_members WHERE space_id = ?4
       UNION SELECT user_id FROM room_access WHERE room_id = ?1`
})
  AND d.user_id != ?3 ${devices.only} AND d.${kind === 'mention' ? 'mentions' : 'streams'} = 1`;

async function targets<T>(
  db: D1Database,
  event: PushEvent,
  devices: typeof PHONES,
  projectId: string,
  now: number,
): Promise<(T & TargetRow)[]> {
  const among = event.kind === 'mention' ? JSON.stringify(event.userIds ?? []) : event.spaceId;
  const { results } = await db
    .prepare(TARGETS(event.kind, devices))
    .bind(event.roomId, projectId, event.actorId, among, now)
    .all<T & TargetRow>();
  const viewing = new Set(event.viewing);
  return results.filter((row) => {
    if (viewing.has(row.viewer)) return false;
    const actor: Actor = {
      userId: row.user_id,
      isPlatformAdmin: false,
      membership: row.role
        ? { spaceId: event.spaceId, role: row.role, bannedAt: row.banned_at }
        : null,
    };
    const room = {
      id: event.roomId,
      spaceId: event.spaceId,
      visibility: row.visibility,
      archivedAt: row.archived_at,
      expiresAt: row.expires_at,
      actorAccess:
        row.can_view === null
          ? null
          : {
              canView: row.can_view === 1,
              canStream: row.can_stream === 1,
              expiresAt: row.access_expires_at,
            },
      capabilities: ALL_CAPABILITIES,
    };
    return can(actor, 'room.view', { room }, now).allowed;
  });
}

async function startedBefore(db: D1Database, event: PushEvent, now: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM stream_starts
       WHERE space_id = ? AND started_at > ? AND room_id = ? AND user_id = ? AND stream_id != ?`,
    )
    .bind(event.spaceId, now - STREAM_AGAIN_MS, event.roomId, event.actorId, event.ref)
    .first();
  return row !== null;
}

type Hub = DurableObjectStub<UserHubDO>;

/** Hands `rows` out to user hubs, a batch each. A batch that fails leaves the others alone. */
async function handOut<T extends TargetRow>(
  env: Env,
  rows: T[],
  send: (hub: Hub, part: T[]) => Promise<number>,
): Promise<void> {
  const batches: Promise<number>[] = [];
  for (let i = 0; i < rows.length; i += PUSH_BATCH) {
    const part = rows.slice(i, i + PUSH_BATCH);
    batches.push(send(env.USER_HUB.get(env.USER_HUB.idFromName(part[0]?.user_id ?? '')), part));
  }
  for (const result of await Promise.allSettled(batches)) {
    if (result.status === 'rejected') console.error('push batch failed', result.reason);
  }
}

async function pushToPhones(env: Env, event: PushEvent, now: number): Promise<void> {
  const config = pushConfig(env);
  if (!config) return;
  const { projectId } = config.settings;
  const rows = await targets<Phone>(env.DB, event, PHONES, projectId, now);
  if (rows.length === 0) return;
  const access = await accessToken(config, now);
  if (!access.ok) return console.error(`push not sent: ${access.code}`);
  const { kind, spaceId: space, roomId: room, ref } = event;
  await handOut(env, rows, (hub, part) =>
    hub.sendPush({
      projectId,
      bearer: access.token,
      messages: part.map((row) => ({
        token: row.token,
        data: { device: row.id, kind, space, room, ref },
      })),
    }),
  );
}

async function pushToBrowsers(env: Env, event: PushEvent, now: number): Promise<void> {
  const rows = await targets<Browser>(env.DB, event, BROWSERS, '', now);
  if (rows.length === 0) return;
  const [keys, about] = await Promise.all([
    webPushKeys(env),
    env.DB.prepare(
      `SELECT u.display_name AS user, r.name AS room, s.name AS space,
              '/s/' || s.slug || '/r/' || r.slug AS url
       FROM rooms r JOIN spaces s ON s.id = r.space_id JOIN users u ON u.id = ? WHERE r.id = ?`,
    )
      .bind(event.actorId, event.roomId)
      .first<{ user: string; room: string; space: string; url: string }>(),
  ]);
  if (!keys || !about) return;
  await handOut(env, rows, (hub, part) =>
    hub.sendWebPush({
      keys,
      messages: part.map(({ endpoint, p256dh, auth, locale, role }) => ({
        browser: { endpoint, p256dh, auth },
        message: webMessage(
          event,
          // The space's pages are closed to a guest of the room alone.
          role ? about : { ...about, url: `/rooms/${event.roomId}` },
          locale,
        ),
      })),
    }),
  );
}

/** Tells the phones and browsers of everyone the event is for. Best effort: never throws. */
export async function pushEvent(bare: Env, event: PushEvent, now = Date.now()): Promise<void> {
  try {
    const env = await withStoredCredentials(bare);
    if (event.kind === 'stream' && (await startedBefore(env.DB, event, now))) return;
    const sends = [pushToPhones(env, event, now), pushToBrowsers(env, event, now)];
    for (const result of await Promise.allSettled(sends)) {
      if (result.status === 'rejected') console.error('push failed', result.reason);
    }
  } catch (err) {
    console.error('push failed', err);
  }
}

/** Sends one batch and forgets the devices Google says are gone. Returns how many went out. */
export async function sendBatch(db: D1Database, batch: PushBatch): Promise<number> {
  const results = await Promise.all(
    batch.messages.map((m) => sendMessage(batch.projectId, batch.bearer, m.token, m.data)),
  );
  const dead = batch.messages.filter((_, i) => results[i] === 'dead').map((m) => m.data.device);
  if (dead.length > 0) {
    await db
      .prepare('DELETE FROM push_devices WHERE id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(dead))
      .run();
  }
  return results.filter((r) => r === 'sent').length;
}

/** The same for browsers: forgets the ones whose push service says they are gone. */
export async function sendWebBatch(db: D1Database, { keys, messages }: WebPushBatch) {
  const authorizations = new Map<string, Promise<string>>();
  const results = await Promise.all(
    messages.map((m) => sendToBrowser(keys, m.browser, m.message, authorizations)),
  );
  const dead = messages.filter((_, i) => results[i] === 'dead').map((m) => m.browser.endpoint);
  if (dead.length > 0) {
    await db
      .prepare('DELETE FROM push_browsers WHERE endpoint IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(dead))
      .run();
  }
  return results.filter((r) => r === 'sent').length;
}
