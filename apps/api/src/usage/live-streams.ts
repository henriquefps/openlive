// SPDX-License-Identifier: AGPL-3.0-only
// The instance-wide cap on concurrent live streams (PLANO 15 brake 11, docs/adr/0056). Realtime
// egress has no Cloudflare spend cap, and the per-room limits and the monthly budget do not bound
// how many streams are live at once. The count reuses stream_starts, which the room already writes
// at every go-live: no new Durable Object, no request to the rooms.
//
// - A go-live reads the open rows seen within the lease: one D1 query on a partial index, so the
//   rows read are about the streams live now. Only run while the cap is set.
// - The room's meter flush (every room tick while live, and at the end of the event that ended a
//   stream) marks its ended streams and, only while the cap is set, refreshes `seen_at` of its
//   live ones: one batch of two statements on a write the flush already does. With the cap off,
//   the only new write is `ended_at` once per stream.
// - A stream that ended without a clean stop (its room stopped flushing, a lost write) stops
//   counting when its `seen_at` is older than the lease.

/**
 * A live stream's row counts while its room refreshed it within this long: three room ticks
 * (ROOM_TICK_MS, 5 minutes, in do/room.ts), so a late or failed flush does not drop a live stream
 * from the count.
 */
export const STREAM_LIVENESS_MS = 15 * 60_000;

/** Streams live across the instance now: open rows of stream_starts seen within the lease. */
export async function countLiveStreams(db: D1Database, now: number): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM stream_starts WHERE ended_at IS NULL AND seen_at >= ?')
    .bind(now - STREAM_LIVENESS_MS)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * The statements a room's meter flush runs: its rows not among `liveIds` are ended (a stream that
 * ended since, or a lost earlier write) and, when `refresh` (the cap is set), its live ones are
 * seen now. Rows written: the streams that ended, plus the live ones when refreshing.
 */
export function streamRowStatements(
  db: D1Database,
  room: { spaceId: string; roomId: string },
  liveIds: readonly string[],
  now: number,
  refresh: boolean,
): D1PreparedStatement[] {
  const ids = JSON.stringify(liveIds);
  const out = [
    db
      .prepare(
        `UPDATE stream_starts SET ended_at = ?1
         WHERE space_id = ?2 AND room_id = ?3 AND ended_at IS NULL
           AND stream_id NOT IN (SELECT value FROM json_each(?4))`,
      )
      .bind(now, room.spaceId, room.roomId, ids),
  ];
  if (refresh && liveIds.length > 0) {
    out.push(
      db
        .prepare(
          `UPDATE stream_starts SET seen_at = ?1
           WHERE room_id = ?2 AND ended_at IS NULL AND stream_id IN (SELECT value FROM json_each(?3))`,
        )
        .bind(now, room.roomId, ids),
    );
  }
  return out;
}
