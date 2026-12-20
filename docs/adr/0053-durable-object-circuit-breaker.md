# 0053. A circuit breaker inside every Durable Object

- Status: Accepted
- Date: 2026-11-07
- Source: Henrique's request after the 2026-11-07 incident; PLANO.md section 15 ("Freios de
  custo"); builds on ADRs 0044 and 0047; works with ADR 0054 (the account-wide limits brake)

## Context

Twice a single Durable Object took the whole instance down for a day on Workers Free (on Workers
Paid the same would have been billed, not refused):

- **2026-10-28**, rows written (ADR 0044): rooms wrote rows per event, and a few tabs left open
  reached the 100,000 rows a day.
- **2026-11-07**, requests: an expired quick room's `RoomDO` alarm re-armed itself in the past
  and fired about **880 times a minute for 2 hours** (about 110,000 DO requests and 3.7 million
  rows read) until Cloudflare refused every request. PR #149 fixed the cause (`expired_at`, and
  `alarmTarget`/`STUCK_DEADLINE_RETRY_MS` in `apps/api/src/do/room.ts`).

Both were one object going wild, and the next bug of that shape will be a different one. The
account-wide view (the admin "Cloudflare limits" panel, ADR 0044) reads Cloudflare's analytics,
which lag minutes, and the account-wide limits monitor and brake (ADR 0054) acts on them every 5
minutes. Neither can stop one object within seconds. That needs a layer inside each object, in real time, that costs
nothing in normal use.

What real use costs, measured with `apps/api/test/free-tier.test.ts` (the scenarios of ADR 0044,
on a fake clock; the setup of each scenario happens at one instant, so it lands in one minute):

| Scenario, busiest object               | Peak per minute (alarm / request / message / total) | Hour (alarm / request / message) |
| -------------------------------------- | --------------------------------------------------- | -------------------------------- |
| Normal group, one hour: `RoomDO`       | 2 / 26 / 20 / 47                                    | 18 / 26 / 622                    |
| One hour of a room: `RoomDO`           | 1 / 19 / 15 / 35                                    | 16 / 19 / 405                    |
| A tab left open for 24 hours: `RoomDO` | 1 / 7 / 6 / 13                                      | 12 / 7 / 124                     |
| Normal group: `SpaceDO`                | 0 / 7 / 5 / 12                                      | 0 / 19 / 5                       |
| Normal group: busiest `UserHubDO`      | 0 / 6 / 8 / 14                                      | 0 / 6 / 8                        |

Other bounds from the code: the room's exact alarms are the presence debounce (at most one a
second, `PRESENCE_DEBOUNCE_MS`), queue offers, announce and grace deadlines, and the 5-minute
tick; a socket sends a lease renewal every 30 s, pointer pings at most 4 a second (held back by
the client, `PING_RATE_PER_S`), chat and voice state on clicks; the WebSocket keepalive is
answered by the runtime and never reaches the object.

## Decision

- **A shared module, `apps/api/src/do/breaker.ts`**, used by `RoomDO`, `SpaceDO` and `UserHubDO`.
  It counts each object's invocations by kind, in memory, in a fixed one-minute and a fixed
  one-hour window: `alarm`, `request` (a fetch or an RPC call) and `message` (an incoming
  WebSocket message), and their total. Nothing is read or written on the hot path. RPC methods
  have no common entry point, so each class lists them for `guardRpc`, which wraps them on the
  prototype; a new RPC method is added to its class's list. `webSocketClose`/`webSocketError` are
  not counted (a socket closes once).
- **Thresholds** (`BREAKER_LIMITS`, per object; `message` and `total` grow with the sockets):

  | Kind    | Per minute             | Per hour                   | Why                                             |
  | ------- | ---------------------- | -------------------------- | ----------------------------------------------- |
  | alarm   | 120                    | 1,200                      | 60x the measured peak a minute, 67x an hour     |
  | request | 1,800                  | 18,000                     | 69x the measured peak a minute                  |
  | message | 3,000 + 480 per socket | 30,000 + 25,200 per socket | 8 a second per socket a minute, 7 over the hour |
  | total   | 3,600 + 480 per socket | 36,000 + 25,200 per socket | the same share on top of its base               |

  The alarm and request limits are fixed: what drives them (the debounce, the tick, deadlines,
  REST calls on joins) does not grow with sustained use, and they catch the 2026-11-07 shape
  within a minute (880 alarms a minute trips in about 8 seconds, at 120). The hour window
  catches a slower loop the minute one lets through: 21 alarms a minute trips within the hour,
  where it would otherwise cost 30,000 requests a day. A loop slower than the hour limits is left
  to the account-wide brake (ADR 0054).

  **Messages scale with the room** (`BREAKER_PER_SOCKET`, the most sockets open in the window:
  counted when a window starts and on every connect). A room has no member ceiling (the
  platform ceilings are per stream: up to 50 viewers, ADR 0013; 12 in voice), and every person may
  send pointer pings at `PING_RATE_PER_S`, 4 a second (240 a minute), for as long as they like.
  With fixed limits 13 people pointing at once would pass 3,000 a minute, and two people pointing
  for an hour (with their renewals) 30,000 an hour, closing the room for 10 minutes. The busiest
  legitimate socket sends about 4.6 a second: pings at the allowed rate, a renewal every 30 s, a
  read receipt for a chat message every 2 s, a mute toggle every 5 minutes. The share is 8 a
  second a minute and 7 over the hour per socket, above that and below the per-socket bucket's
  10, so the object limit only catches many sockets each looping under their own bucket (a client
  bug in every tab), and the base keeps a small room's slack. Incoming WebSocket messages are also
  the cheapest kind (Cloudflare bills them 20:1).

- **Per socket, a token bucket** (the idea of `PING_RATE_PER_S`/`PING_BURST`):
  `SOCKET_MESSAGE_RATE_PER_S` = 10 and `SOCKET_MESSAGE_BURST` = 120. A busy tab sends about 5 a
  second at most (a steady 5 a second never empties it); a client in a loop sends hundreds.
- **When an object trips:**
  - it is **open for `BREAKER_COOLDOWN_MS` (10 minutes)**: the alarm is deleted
    (`deleteAlarm`) and nothing re-arms it (`scheduleAlarm` returns at once while open), an
    alarm that still fires returns at once, a WebSocket upgrade is accepted and closed with
    **1013** (as a refused upgrade gets when the quota is out, PROTOCOL.md 1.15; clients then
    wait 15 minutes, the helper too), a message closes its socket with 1013, and a guarded RPC throws
    `BREAKER_OPEN_ERROR`. The Worker answers that error as it answers the quota,
    `503 do_quota_exceeded`, with `Retry-After` the cool-down; the space's chat unread list
    counts a tripped room as nothing unread instead of failing, and the cron's thumbnail sweep
    leaves that room's thumbnails for its next run. No protocol change: 1013 and
    `do_quota_exceeded` already exist.
  - it logs **one** `console.error` ("durable object circuit breaker tripped", with the object
    class and id, the cause, the window, the counts and the end of the cool-down) and writes
    **one** Analytics Engine point
    (`blob1 = breaker`, docs/observability.md). Counting stops while open, so a trip is reported
    once, not per invocation.
  - the trip's end time is kept in the object's storage (`ctx.storage.kv`, one key, written once
    per trip) and read once per instance, so an eviction or hibernation during the cool-down
    does not end it early. That read is the only storage access the breaker adds: one row per
    wake-up.
  - after the cool-down the next event is served as usual, with fresh counts. Nothing re-arms
    the alarm on its own: the next event (a viewer's renewal, a connect) does, through the usual
    `scheduleAlarm`.
- **When a socket trips**, only that socket is closed with 1013, through the object's usual
  disconnect (its slots, queue places and voice are cleaned up), and the trip is logged and
  measured once (`cause = socket`). The object stays closed; the other sockets are served.
- **Visible to the admin**: the status pages (admin overview and space status) read the trips
  from Analytics Engine with one more query (7 per load instead of 6, cached a minute), and list
  them by object class and cause. The log names the object id.
- **With the limits brake (ADR 0054)**: the brake's checks come first, so a dormant object returns
  before the breaker counts anything (its alarms and messages never add up to a trip), and the
  brake's `brakeSleep` RPC is not in any `guardRpc` list, so it reaches a tripped object too. The
  two closes are told apart by their 1013 reason: `circuit_breaker` here, `limits_brake` for the
  brake (which the clients show as the instance's own pause). Over REST the breaker answers a plain
  `do_quota_exceeded` (no `reason`), the brake adds `reason: limits_brake`.
- **Tests**: `apps/api/test/breaker.test.ts` (a looping alarm trips, stops re-arming and refuses
  everything, then resumes after the cool-down; a flood on one socket closes only that socket;
  the hour and total windows; a trip survives a new instance; the busiest legitimate room, from 2
  to 50 people (the viewer ceiling) all pinging at the allowed rate with renewals, voice, chat and read receipts for
  an hour, never trips, while 20 sockets each looping at 9.5 a second do; 14 real sockets pinging
  at the allowed rate for a minute, past the fixed base, keep the room open; `brakeSleep` reaches
  a tripped room and a dormant room's alarms are not counted), and the three scenarios of
  `free-tier.test.ts` assert that no object trips. Those scenarios also hold console lines to 0,
  so a trip there would fail them twice.

## Consequences

- A tripped room is unusable for 10 minutes (sockets closed with 1013, the web waits 15
  minutes), its meter flush and presence wait for the next event, and a quick room past its
  expiry closes on the next event instead of on its alarm. A broken room for 10 minutes is far
  cheaper than the instance down for a day.
- A web client that closed with 1013 says the instance hit a Cloudflare limit, which is close to
  what happened (the breaker stopped it from hitting one); the admin sees the real cause in the
  status page and the log.
- The windows are fixed, so a burst across a window edge can reach almost twice a limit before
  it trips; the limits are far enough above use that this does not matter.
- Counts are per instance and are lost on eviction; a loop keeps its object awake, so it is
  counted. A trip is not lost.
- An RPC added without its class's `guardRpc` list is not counted; the lists sit at the end of
  each object's file.
