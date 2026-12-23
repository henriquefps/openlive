// SPDX-License-Identifier: AGPL-3.0-only
import type { Role, RoomVisibility } from '@openlive/protocol';
import { type Actor, can } from '../auth/can';
import { ALL_CAPABILITIES } from './capabilities';

// Who can be mentioned in a room's chat (docs/PROTOCOL.md 7.6, ADR 0068): everyone who may enter
// it, by the rule that lets them in. The room asks D1 only for a message with an @name.

/** What can('room.view') needs of one person, as read next to the room. */
export interface EntryColumns {
  user_id: string;
  role: Role | null;
  banned_at: number | null;
  can_view: number | null;
  can_stream: number | null;
  access_expires_at: number | null;
  visibility: RoomVisibility;
  archived_at: number | null;
  expires_at: number | null;
}

/** Whether the person of a row may enter the room. */
export function mayEnter(
  row: EntryColumns,
  { spaceId, roomId }: { spaceId: string; roomId: string },
  now: number,
): boolean {
  const actor: Actor = {
    userId: row.user_id,
    isPlatformAdmin: false,
    membership: row.role ? { spaceId, role: row.role, bannedAt: row.banned_at } : null,
  };
  const room = {
    id: roomId,
    spaceId,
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
}

export interface Mentionable {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  /** In the space, not only let into this room. */
  inSpace: boolean;
  since: number;
}

interface Row extends EntryColumns {
  display_name: string;
  avatar_url: string | null;
  since: number;
}

const QUERY = (who: string) => `
SELECT u.id AS user_id, u.display_name, u.avatar_url, m.role, m.banned_at,
       COALESCE(m.joined_at, a.granted_at) AS since,
       a.can_view, a.can_stream, a.expires_at AS access_expires_at,
       r.visibility, r.archived_at, r.expires_at
FROM rooms r
JOIN spaces s ON s.id = r.space_id AND s.deleted_at IS NULL AND s.suspended_at IS NULL
JOIN users u ON u.id IN (${who}) AND u.deleted_at IS NULL AND u.banned_at IS NULL
LEFT JOIN space_members m ON m.space_id = r.space_id AND m.user_id = u.id
LEFT JOIN room_access a ON a.room_id = r.id AND a.user_id = u.id
WHERE r.id = ?1`;
const EVERYONE = QUERY(`SELECT user_id FROM space_members WHERE space_id = ?2
                        UNION SELECT user_id FROM room_access WHERE room_id = ?1`);
const SOME = QUERY('SELECT value FROM json_each(?2)');

/** Everyone who may enter the room now, or those of `userIds` who may. */
export async function mentionable(
  db: D1Database,
  room: { spaceId: string; roomId: string },
  userIds?: readonly string[],
  now = Date.now(),
): Promise<Mentionable[]> {
  const { results } = await db
    .prepare(userIds ? SOME : EVERYONE)
    .bind(room.roomId, userIds ? JSON.stringify(userIds) : room.spaceId)
    .all<Row>();
  return results
    .filter((row) => mayEnter(row, room, now))
    .map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      role: row.role ?? 'guest',
      inSpace: row.role !== null,
      since: row.since,
    }));
}
