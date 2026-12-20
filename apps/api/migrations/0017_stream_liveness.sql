-- The instance-wide cap on concurrent live streams (docs/adr/0056): stream_starts also says when a
-- stream ended and when its room last saw it live, so a go-live can count the live streams with
-- one indexed read instead of asking every room. `seen_at` is refreshed by the room's meter flush
-- (every 5-minute room tick) only while the cap is set; a row whose room stopped refreshing it
-- (a stream that ended without a clean stop) stops counting once it is older than the lease.
ALTER TABLE stream_starts ADD COLUMN ended_at INTEGER;
ALTER TABLE stream_starts ADD COLUMN seen_at INTEGER;
UPDATE stream_starts SET seen_at = started_at;
-- Rows from before this migration: anything started over a day ago has long ended.
UPDATE stream_starts SET ended_at = started_at
  WHERE started_at < (CAST(strftime('%s', 'now') AS INTEGER) - 86400) * 1000;
-- Only the open rows (live, or stale until the lease runs out), so the count reads a handful.
CREATE INDEX stream_starts_open_idx ON stream_starts (seen_at) WHERE ended_at IS NULL;
