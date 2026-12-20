# 0044. DO writes within the free tier: leases and meter in memory, one room tick

- Status: Accepted
- Date: 2026-10-28
- Source: Task W1 (production incident of 2026-10-28); PLANO.md principle 7; refines ADRs 0005,
  0031, 0041

## Context

On 2026-10-28 production (Workers Free) reached the Durable Objects limit of **100,000 rows
written a day**. From then on every Durable Object call failed with `Exceeded allowed rows written
in Durable Objects free tier.`, every socket (`/ws/rooms`, `/ws/spaces`, `/ws/hub`) got a 500, and
the web showed "Connection lost. Reconnecting…" until 00:00 UTC. Fitting the free tier in normal
use is a product promise (PLANO principle 7, ADRs 0005 and 0041), so this was a product bug.

The Workers Free daily limits that this app can reach, checked in the Cloudflare docs on
2026-10-28 (`apps/api/src/usage/free-tier.ts`):

| Limit                                                                                     | Per day   | Source                                                      |
| ----------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------- |
| Durable Object requests (HTTP, RPC sessions, WebSocket messages, alarm invocations)       | 100,000   | developers.cloudflare.com/durable-objects/platform/pricing/ |
| Durable Object duration (GB-s)                                                            | 13,000    | same                                                        |
| Durable Object rows read (SQLite)                                                         | 5,000,000 | same                                                        |
| Durable Object rows written (SQLite; "each setAlarm() is billed as a single row written") | 100,000   | same                                                        |
| D1 rows read                                                                              | 5,000,000 | developers.cloudflare.com/d1/platform/pricing/              |
| D1 rows written                                                                           | 100,000   | same                                                        |
| Worker requests                                                                           | 100,000   | developers.cloudflare.com/workers/platform/limits/          |

Cloudflare documents that all reset at 00:00 UTC (but see "Reset seen to lag" below); past one,
every further operation of that kind fails. The DO page applies
a 20:1 ratio to incoming WebSocket messages "for compute requests billing-only", so whether the
free limit counts them 1:1 is not stated; the figures below give both. On Workers Paid, larger
monthly amounts are included and use beyond them is billed, not refused (see the panel below). Rows written include index
rows: measured locally with `cursor.rowsWritten`, a new `slots` row costs 4 (table, primary key,
two indexes), a new `meta` row 2, an `UPDATE` that touches no indexed column 1, an upsert whose
`WHERE` skips the update 0.

**Measured, not guessed.** `apps/api/test/free-tier.test.ts` drives the real Worker and objects
on a fake clock and counts, per object and per source, every statement's `rowsWritten` and
`rowsRead`, every `setAlarm`, DO requests (fetch, RPC, alarms; WebSocket messages apart), D1
`rows_read`/`rows_written` and Worker requests (`apps/api/test/write-counter.ts`). Before this
change (main at 3ff375e, same harness):

| Scenario                                                                             | DO rows written | Largest sources                                                     |
| ------------------------------------------------------------------------------------ | --------------- | ------------------------------------------------------------------- |
| One hour of a room: 1 streamer, 3 viewers, 3 in voice, 6 chat messages, sidebar, hub | 3,218           | meter accrual 1,344, lease renew 1,080, alarms 322, meter flush 182 |
| A normal group, one hour: 5 friends, 4 watch, 5 in voice, 20 messages                | 4,388           | meter accrual 1,820, lease renew 1,440, alarms 330, chat 260        |
| One web tab left open on a stream for 24 hours, nothing else                         | 33,932          | meter accrual 12,985, lease renew 8,640, alarms 7,306, flush 4,322  |

The causes, all per event or per renewal rather than per change:

1. **Lease renewal** (`slot.renew` every 10 s per viewer) was an `UPDATE` of the slot row.
2. **The usage meter** wrote its running totals at the start of _every_ event (a renewal included),
   so each renewal cost two rows.
3. **The alarm** was set to the earliest deadline, and the earliest lease moved on every renewal: a
   `setAlarm` per renewal. The meter's due time was deleted and re-inserted every minute.
4. Smaller ones: the presence due time in `meta` on every event, the room snapshot rewritten on
   every connect, `INSERT OR REPLACE` (a delete plus an insert) for a mute toggle, the chat rate
   limit's four rows per message, `markRead` and chat people rewritten unchanged.

Three tabs left open on a stream for a day are about 100,000 rows: the outage's shape.

## Decision

- **Leases live in memory** (`RoomStore`, `apps/api/src/room/store.ts`). A renewal moves the
  in-memory expiry and writes the row only when the stored expiry is `LEASE_PERSIST_MS` (5 min)
  behind: one row per viewer per 5 minutes instead of 360 an hour. Slot rows are still written on
  grant and release, so the slots themselves survive anything. After an eviction the map is
  rebuilt from the rows: a stored expiry younger than `LEASE_PERSIST_MS` may hide renewals made in
  memory, so it gets a full lease from the wake-up; an older one is kept, so a viewer that is gone
  still loses the slot (at most `LEASE_PERSIST_MS` + 2 leases after its last renewal) instead of
  every wake-up extending it. Hibernation is unaffected: nothing else is needed to wake up.
- **The lease is 90 s, renewed every 30 s** (was 30 s / 10 s; protocol 1.15, clients already
  renew every `leaseMs / 3`). A renewal is a DO request, and a hidden browser tab may run timers
  only once a minute. A closed socket still frees its slots at once; the lease only bounds a socket
  that died without a close.
- **The meter accrues in memory** and writes its row only when what accrues per second changes (a
  slot, pull or stream comes or goes: `rateKey`), after a join, and after a flush
  (`apps/api/src/room/meter.ts`). Between those, the stored row accrued from its `last_at` at the
  same rates gives the same totals, so an eviction loses nothing.
- **One room tick of 5 minutes** (`ROOM_TICK_MS`, on the wall-clock grid) serves the periodic work
  that tolerates lateness, so one alarm serves all of it: the meter flush to D1 (was every
  minute), the presence refresh to the SpaceDO (on the first tick past 5 minutes after the last
  push, so at most every 10 minutes as before), and the lease sweep. Expired leases are also swept
  at the start of every event (another viewer's renewal arrives within 30 s); with someone queued
  for the stream, the alarm keeps the exact lease deadline, so the queue never waits on the tick.
- **The alarm only moves earlier.** `setAlarm` is a write, and deadlines that move later on every
  event would rewrite it every time; an alarm left earlier than needed fires, finds nothing due and
  is set again. The SpaceDO does the same with its presence TTL alarm. The presence due time is
  memory only, recomputed by every event.
- **Nothing is written when it did not change**: the `meta` upsert, chat people and read positions
  (`WHERE` on the upsert), the helper's status in the hub, a voice participant (an upsert, not a
  `REPLACE`). The chat rate limit moves to memory (`chat_rate` is dropped); an eviction only
  forgets the sends of a user who was quiet long enough for the object to be evicted.
- **Budgets in CI.** `apps/api/test/free-tier-budget.ts` holds, per scenario, the most each object
  class may write and the other limits' figures, with the measured values they came from; the test
  fails on a regression. The one-hour scenario's total is held to a tenth of the 3,218 rows above.
- **When a limit is reached anyway**, the Worker answers `503 do_quota_exceeded` with `Retry-After`
  (seconds to 00:00 UTC). A browser cannot read the status of a refused WebSocket upgrade, so an
  upgrade is accepted, gets `error { code: do_quota_exceeded }` and is closed with 1013 ("try again
  later"); the web says "This instance hit a Cloudflare daily free limit. Cloudflare documents a
  reset at 00:00 UTC, but it can take up to 24 hours to clear" and tries again every 15 minutes
  instead of within seconds. `Retry-After` stays the seconds to 00:00 UTC: the earliest the block
  can lift, not a promise. The SFU session (`POST /api/rtc/rooms/:id/ice` and `/session`) follows
  the queries' no-retry rule (`isWaitError`, task C1): after a 503 `do_quota_exceeded` it sends
  nothing for 15 minutes (60 s after a 429), and the pulls waiting on it pull again once it opens.
- **When a limit is reached anyway**, that only happens on Workers Free (on Paid the amounts are
  billed beyond, not refused), so the 503 and the 1013 close above are Free-only in practice.
- **The admin overview has a "Cloudflare limits" panel** (`GET /api/admin/limits`,
  `apps/api/src/usage/cloudflare-limits.ts`): one row per limit with the figure, the limit, a
  progress bar and the share, warning from 70 % and critical from 90 %; on Free, today (UTC) and
  the last 24 hours side by side (see "Reset seen to lag"); when Cloudflare documents the reset
  (00:00 UTC, shown in local time) and when the figures were read (Cloudflare's analytics lag a few
  minutes; the Worker caches them 5 minutes, so the panel spends almost nothing itself). Figures
  come from the GraphQL Analytics API with the instance's `CLOUDFLARE_API_TOKEN` (Account
  Analytics: Read, which the usage cron's token already has): `durableObjectsPeriodicGroups`
  (`rowsWritten`, `rowsRead`, `duration`), `durableObjectsInvocationsAdaptiveGroups` (`requests`,
  which counts WebSocket messages to hibernating objects), `d1AnalyticsAdaptiveGroups`
  (`rowsWritten`, `rowsRead`) and `workersInvocationsAdaptive` (`requests`). The dataset names
  are the documented ones; the DO docs list no rows or duration fields (`rowsRead`, `rowsWritten`
  and `duration` in GB-s are what public Cloudflare usage scripts query on
  `durableObjectsPeriodicGroups`). Every figure is its own query: one the API refuses shows "not
  available" with the reason (a missing variable, a token permission, a field the account does not
  expose) and Cloudflare's own message, never a zero; a disclosure under the table shows every
  query and its raw answer (the endpoint is the platform admin's only).
- **The plan is detected, or chosen.** `GET /accounts/:id/subscriptions` (needs Billing Read) is
  read once an hour; the docs list no rate plan id for Workers Paid, so a live subscription whose
  plan id or name mentions Workers and paid (or bundled, standard, unbound) counts as Paid, and a
  readable list without one as Free. The admin can override it in the panel (`PUT
/api/admin/workers-plan`: detect, the default, Free or Paid; stored in `platform_settings`
  `workers_plan`, audited); when detection fails and nothing is chosen, the panel asks. On Free the
  panel shows today against the daily caps and says the app stops at 100 %. On Paid it shows the
  calendar month so far (UTC; Cloudflare's billing month may start on another day) against the
  included amounts (Durable Objects 1 million requests, 400,000 GB-s, 25 billion rows read, 50
  million rows written; D1 25 billion read, 50 million written; Workers 10 million requests), the
  overage at list prices ($0.15, $12.50, $0.001, $1.00, $0.001, $1.00, $0.30 per million, plus
  the $5 monthly minimum), and, compared to the free tier, today's share of each daily cap, since
  the CI budgets keep normal use within it either way. The setup script does not ask for the plan:
  the panel's choice is enough, and the token permission that enables detection is named there.

## Reset seen to lag, and the panel's zeros (2026-10-29, task L2)

- **What happened.** Production was refused rows written ("Exceeded allowed rows written in
  Durable Objects free tier") on RoomDO and UserHubDO from 00:12 to at least 00:20 UTC on
  2026-10-29, after the documented reset; the dashboard showed RoomDO at about 106,000 requests
  "last 24 h". It cleared later (the time was not recorded). Others report the same on the
  Cloudflare Community ("Durable Objects rows_read quota still blocked after 00:00 UTC reset",
  community.cloudflare.com/t/974180 and /957840).
- **What the docs say.** developers.cloudflare.com/durable-objects/platform/pricing/ (checked
  2026-10-29): "Daily free limits reset at 00:00 UTC" and "If you exceed any one of the free tier
  limits, further operations of that type will fail with an error." Nothing mentions a rolling
  window. Whether the lag is a rolling 24-hour window or a delayed reset cannot be told from
  outside, so the app's copy is neutral: Cloudflare documents 00:00 UTC; the limit can take up to
  24 hours to free up, as the last 24 hours' use drops. The panel shows both windows on Free.
- **The panel showed zeros.** Every figure was 0 while requests were clearly happening. A query
  Cloudflare refused would have shown "not available", so the queries were probably accepted and
  the window is the likely cause: the panel only had "today (UTC)", it was looked at minutes after
  00:00 UTC, Cloudflare's analytics lag a few minutes, and an empty group list was summed to 0.
  Fixes: a "last 24 hours" window (`datetime_geq`/`datetime_leq` with `Time` variables, as the
  Workers GraphQL tutorial filters `workersInvocationsAdaptive`; D1 by `datetimeHour`, since its
  docs filter only on `date`); an empty answer is shown as "no data from Cloudflare for this
  window yet" next to the 0; a group without the field is "not exposed", not 0; the errors page's
  shapes (developers.cloudflare.com/analytics/graphql-api/errors/: a 200 or a 4xx with `errors`)
  are read on every status; and the raw answers are one click away, so the next surprise is
  diagnosed from the panel instead of guessed. The figures could not be checked against the real
  account in this task (no production access); the raw disclosure is how to check them.

## Results

Same harness, after (`pnpm --filter @openlive/api exec vitest run test/free-tier.test.ts`):

| Scenario                     | DO rows written          | DO rows read      | DO requests 1:1 (20:1)       | D1 rows written |
| ---------------------------- | ------------------------ | ----------------- | ---------------------------- | --------------- |
| One hour of a room           | 3,218 → **289** (11.1x)  | 52,597 → 28,825   | 1,249 (167) → 479 (81)       | 93 → 45         |
| Normal group, one hour       | 4,388 → **547** (8.0x)   | 86,840 → 70,620   | 1,732 (213) → 729 (122)      | 77 → 29         |
| A tab left open for 24 hours | 33,932 → **1,532** (22x) | 348,743 → 104,689 | 10,263 (2,047) → 3,348 (604) | 1,448 → 294     |

The normal group's day (3 such hours, each with its setup) is about **1,640 rows written** (target
under 20,000; before, about 13,200), 2,200 DO requests counting WebSocket messages 1:1, and well
under 5 % of every other limit. What is left is proportional to what people do (chat messages,
voice joins and mute toggles, publishing, subscribing), not to time.

## Consequences

- A slot of a socket that died without a close can outlive its lease: until the next event in the
  room (30 s while anyone watches) or the next tick (5 min); after an eviction, up to
  `LEASE_PERSIST_MS` + 2 leases. Someone queued gets the exact deadline.
- The usage estimate in D1 and the quota brakes (brake 4's grace counts from the first flush that
  saw the block) are up to 5 minutes behind instead of 1. A stream that ends still flushes at once.
- Tests that moved stored rows behind the room's back (the meter's `last_at`, a slot's
  `expires_at`, `presence_due`) now move the in-memory state (`elapseMeter`, `storeOf`).
- Rows read are not limited by this change: the one-hour room reads about 29,000 rows (0.6 % of the
  limit); the harness reports them and the budgets hold them.
- PLANO.md is not edited by this task (out of bounds for workers); its principle 7 is what this
  ADR serves.
