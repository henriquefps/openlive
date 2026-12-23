// SPDX-License-Identifier: AGPL-3.0-only
import { type Actor, can } from '../auth/can';
import type { Role, RoomVisibility } from '@openlive/protocol';
import { withStoredCredentials } from '../credentials/store';
import { ALL_CAPABILITIES } from '../room/capabilities';
import { accessToken, type PushData, type PushKind, pushConfig, sendMessage } from './fcm';

// Who gets a push for something that happened in a room, and the sending (ADR 0063). A message is
// one request to Google, and Workers Free allows 50 per invocation, so the room only picks the
// devices and hands them out in batches to user hubs, one invocation each. It costs one D1 read
// per event and no Durable Object write.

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
  /** App tokens whose phone has the room on screen now. */
  viewing: string[];
}

export interface PushBatch {
  projectId: string;
  bearer: string;
  messages: { token: string; data: PushData }[];
}

interface TargetRow {
  id: string;
  token: string;
  user_id: string;
  app_token_id: string;
  role: Role | null;
  banned_at: number | null;
  can_view: number | null;
  can_stream: number | null;
  access_expires_at: number | null;
  visibility: RoomVisibility;
  archived_at: number | null;
  expires_at: number | null;
}

const TARGETS = (kind: PushEvent['kind']) => `
SELECT d.id, d.token, d.user_id, d.app_token_id, m.role, m.banned_at,
       a.can_view, a.can_stream, a.expires_at AS access_expires_at,
       r.visibility, r.archived_at, r.expires_at
FROM push_devices d
JOIN app_tokens t ON t.id = d.app_token_id AND t.revoked_at IS NULL AND t.expires_at > ?5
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
  AND d.user_id != ?3 AND d.project_id = ?2 AND d.${kind === 'mention' ? 'mentions' : 'streams'} = 1`;

async function targets(
  db: D1Database,
  event: PushEvent,
  projectId: string,
  now: number,
): Promise<TargetRow[]> {
  const among = event.kind === 'mention' ? JSON.stringify(event.userIds ?? []) : event.spaceId;
  const { results } = await db
    .prepare(TARGETS(event.kind))
    .bind(event.roomId, projectId, event.actorId, among, now)
    .all<TargetRow>();
  const viewing = new Set(event.viewing);
  return results.filter((row) => {
    if (viewing.has(row.app_token_id)) return false;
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

/** Tells the phones of everyone the event is for. Best effort: never throws. */
export async function pushEvent(env: Env, event: PushEvent, now = Date.now()): Promise<void> {
  try {
    const config = pushConfig(await withStoredCredentials(env));
    if (!config) return;
    if (event.kind === 'stream' && (await startedBefore(env.DB, event, now))) return;
    const { projectId } = config.settings;
    const rows = await targets(env.DB, event, projectId, now);
    if (rows.length === 0) return;
    const access = await accessToken(config, now);
    if (!access.ok) return console.error(`push not sent: ${access.code}`);
    const { kind, spaceId: space, roomId: room, ref } = event;
    const batches: Promise<unknown>[] = [];
    for (let i = 0; i < rows.length; i += PUSH_BATCH) {
      const part = rows.slice(i, i + PUSH_BATCH);
      const hub = env.USER_HUB.idFromName(part[0]?.user_id ?? '');
      const messages = part.map((row) => ({
        token: row.token,
        data: { device: row.id, kind, space, room, ref },
      }));
      batches.push(env.USER_HUB.get(hub).sendPush({ projectId, bearer: access.token, messages }));
    }
    for (const result of await Promise.allSettled(batches)) {
      if (result.status === 'rejected') console.error('push batch failed', result.reason);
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
