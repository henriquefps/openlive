# 0056. An optional cap on live streams across the instance, counted from stream_starts

- Status: Accepted
- Date: 2026-12-03
- Source: Henrique's decision of 2026-12-03 (task C4); PLANO.md section 15 ("Freios
  de custo", brake 11); builds on ADRs 0005, 0037, 0044 and 0054

## Context

- Cloudflare Realtime (SFU and TURN) egress has **no spending cap**: Cloudflare's spend
  management covers Workers and Durable Objects only. Above the included 1,000 GB a month it bills
  $0.05/GB and never refuses.
- What bounds it today is per room or per month. Per room: `maxViewersPerStream` (6),
  `maxBitrateKbps` (25,000 at most) and `maxStreams` (5). Per month: the budget brake (ADR 0037),
  which blocks new streams at about 95 % of the estimate and ends live ones after the meter flush
  (up to 5 minutes, the room tick of ADR 0044) plus a 10-minute grace.
- Nothing bounds how many streams are live **at once**. A full stream (25 Mbps, 6 viewers, the
  ~1.5× overhead of ADR 0027) is about 101 GB an hour, about $5 an hour above the included
  amount; a full room of 5 is about $25 an hour, and several rooms multiply it. On an instance with
  an unlimited or large budget, the monthly brake reacts after the fact.
- Constraints: no new hot Durable Object (the incidents behind ADRs 0044, 0053 and 0054), no D1
  write per request, nothing added on the Workers Free tier while the setting is off, and robust to
  streams that ended without a clean stop.

## Decision

### The setting

- A platform setting **`maxLiveStreams`**: the most streams live at once across the instance, an
  integer from 1 to 10,000, or `null` for no cap. **Default `null`**: nothing changes until the
  platform admin sets it.
- Stored in the `budget` key of `platform_settings` with the other cost brakes; saved through
  `PUT /api/admin/settings` (platform admin only, `403 forbidden` otherwise), validated by the
  server and written to the audit log with the rest of the settings (`platform.settings.update`).
  The field is optional on input: a client that does not send it (the admin page before this
  change) keeps the current value; `null` turns the cap off.
- At the cap, a new go-live (`POST .../publish` from the helper, `POST .../browser/publish` from a
  tab) is refused with **`409 instance_stream_limit_reached { limit }`** (protocol 1.23), after the
  quota, preset and bitrate checks. **Streams already live are never ended by it**, also when the
  admin lowers the cap below the number live: the cap only refuses new go-lives.
- `GET /api/admin/overview` reports `liveStreams: { count, limit }`, so the admin panel can show
  "N of M live". Both are `null` while the cap is off.

### Counting

The count reuses `stream_starts`, the row the room already writes at every `stream.announce`
(protocol 11.7). Migration 0017 adds two columns and one partial index:

- `ended_at`: set when the stream ends;
- `seen_at`: when its room last saw it live; the insert sets it to the start;
- `stream_starts_open_idx ON stream_starts (seen_at) WHERE ended_at IS NULL`.

A stream is **live** when its row has no `ended_at` and `seen_at` is within the **lease of 15
minutes** (three room ticks, so one late or failed flush does not drop it):

```sql
SELECT COUNT(*) FROM stream_starts WHERE ended_at IS NULL AND seen_at >= :now - 15 min
```

The room keeps its rows current from its meter flush, which already runs every room tick (5
minutes) while a stream is live and at the end of the event that ended one. In one D1 batch:

1. its rows not among its live streams get `ended_at` (the stream that just ended, or a write lost
   earlier); this runs only when a stream ended since the last success, or while the cap is set;
2. while the cap is set, its live rows get `seen_at = now`.

A stream that ended without a clean stop (a room whose flushes stopped, a lost write) stops
counting when its `seen_at` passes the lease. Rows from before the migration are seen at their
start, and those started over a day earlier are ended by the migration.

### Cost

| When                               | DO requests | D1 queries          | D1 rows read                                              | D1 rows written                                     |
| ---------------------------------- | ----------- | ------------------- | --------------------------------------------------------- | --------------------------------------------------- |
| Go-live, cap off                   | 0 more      | 0 more              | 0 more (the settings are read once now, as before)        | 0                                                   |
| Go-live, cap set                   | 0 more      | 1                   | the open rows seen within the lease (≈ the live streams)  | 0                                                   |
| Stream start (announce)            | 0           | 0 more (same batch) | 0                                                         | the same row, plus its entry in the partial index   |
| Stream end                         | 0           | 1 batch             | the space's starts of the last 7 days (its index)         | 1 row (and its index entry)                         |
| Each room tick while live, cap set | 0           | 1 batch             | the space's starts of the last 7 days, plus the live rows | 1 per live stream in the room (and its index entry) |
| Each room tick while live, cap off | 0           | 0                   | 0                                                         | 0                                                   |
| `GET /api/admin/overview`          | 0           | 1 while the cap set | the live rows                                             | 0                                                   |

With the cap on, a room with 5 live streams writes about 10 rows every 5 minutes, about 2,900 a
day if it streams all day: under 3 % of the Workers Free 100,000 D1 rows written a day. With the
cap off (the default) the only additions are the index entry at the start and one write at the
end of each stream.

## Consequences

- The cap is **soft**. A stream counts from its `stream.announce`, up to 60 seconds after its
  publish, so go-lives started within the same minute may all pass the check and go over the cap
  by that many. The per-room limit still counts publications in flight.
- After the admin turns the cap on, a stream that was already live and started more than 15
  minutes before counts again at its room's next tick, within 5 minutes; until then the count is
  low by those streams.
- A stream that ended uncleanly keeps its place for up to 15 minutes.
- No Durable Object is asked anything to count, and no counter exists to drift: the rooms are the
  source and D1 is read once per go-live.
- The admin page has to add the field (another change redoes those pages); the error code is
  translated in every supported language for the web and the mobile app, and the helper's CLI
  explains it.

## Alternatives considered

- **A counter in a Durable Object** (one per instance, incremented and decremented by the rooms):
  exact, but a new object every go-live, stop and tick goes through, the hot single point the
  incidents behind ADRs 0044 and 0053 warn against, and a counter that drifts when a decrement is
  lost.
- **Asking the rooms or spaces** (the `SpaceDO` presence): one request per space at every go-live.
- **`realtime_sessions`**: written at publish, but without an end or any liveness, and a viewer
  session per tab adds rows.
- **The usage meter** (`usage_daily`): one row per space and day, without stream granularity.
- **Refreshing `seen_at` always**, so the overview can show the count with the cap off: about 24
  rows written an hour per live stream on every instance, for a number only the cap needs.
