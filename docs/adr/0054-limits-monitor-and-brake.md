# 0054. Limits monitor and brake: alerts and an account-wide stop below 100 %

- Status: Accepted (amended 2026-12-03: billing cycle, per-cycle cap, release rule, Spend
  Management)
- Date: 2026-11-07
- Source: Henrique's request after the 2026-11-07 incident; PLANO.md section 15 ("Freios de
  custo"); refines ADR 0044

## Context

Production was down for a day twice because a Durable Objects limit ran out: on 2026-10-28 rows
written (ADR 0044), and on 2026-11-07 an expired quick room whose alarm fired in a loop (about
110,000 DO requests in 2 hours, fixed in #149). Both times nobody knew until the app stopped.

- The admin's **Cloudflare limits** panel (ADR 0044) reads every limit from the GraphQL Analytics
  API, but only while someone has it open.
- The figures are **account-wide**: every Worker of the Cloudflare account counts, not only
  Openlive. A runaway bug in Openlive uses up the same daily limit the account's other projects
  depend on, so stopping at 100 % (what Cloudflare does on Workers Free) is already too late for
  them.
- On **Workers Paid**, use beyond the included amounts is billed, not refused. Since late 2026
  Cloudflare has **spend caps** (Spend Management, beta): per account, one for Workers (requests
  and CPU time) and one for Durable Objects (requests, duration, rows read and written), each a
  USD amount beyond the included usage. Reaching one **blocks that product for the whole account**
  (every Worker or every Durable Object of every project on it) **until the billing cycle ends**.
  They do not cover D1, R2, Queues, Realtime or Workers Logs. So a cap is a last net, not a brake:
  the app's own brake has to stop Openlive before it, or Openlive takes the account's other
  projects down with it for up to a month.
- Alarms run without the Worker, and an open socket sends its messages straight to its object:
  refusing requests in the Worker does not stop an object that is already awake (the 2026-11-07
  loop was an alarm).

## Decision

### Monitor

- The cron changes from every 15 to **every 5 minutes** (`*/5 * * * *`). Each run is the limits
  monitor (`apps/api/src/usage/limits-monitor.ts`); the real Realtime usage copy and the sweeps keep
  their 15 minutes (they run on the quarter-hour runs). Why 5: Cloudflare's analytics lag a few
  minutes, and at the 2026-11-07 rate (about 900 DO requests a minute) the 20,000 requests between
  an 80 % brake and the Free limit last about 22 minutes, so a 5-minute run plus the lag stops it
  with room to spare. Every minute would be 1,440 runs and about 10,000 GraphQL queries a day for
  little gain.
- Each run reads **today (UTC)** for every metric in `LIMIT_METRICS` with the panel's queries, and
  on Workers Paid also the **billing cycle** so far against `PAID_MONTHLY_INCLUDED` (both windows
  then also read the Worker's CPU time, `PAID_METRICS`; Workers Free has no daily CPU total). The
  plan is the admin's choice or the detected one (cached an hour); an unknown plan is compared as
  Workers Free, the safe side. See "Amendment" for the cycle.
- The **snapshot** (figures, the share of each limit, on Paid the month's overage and today's part
  of it, `fetchedAt`) is stored in `platform_settings` (`limits_snapshot`). The admin panel shows it
  without asking Cloudflare.
- **Cost of a run:** 7 GraphQL queries (16 on Paid), well under Cloudflare's 300 queries per
  5 minutes per user (developers.cloudflare.com/analytics/graphql-api/limits/; the panel adds up to
  21 when open). In D1: one query reading at most five rows, and **one row written** (the snapshot).
  The brake's state and the alerts are written only when they change. A day: 288 cron invocations
  (96 before; counted against the 100,000 Worker requests to be safe), about 2,000 GraphQL queries
  (4,000 on Paid), about 1,440 D1 rows read and 290 rows written (0.3 % of the Free daily limit).
  External subrequests per run stay under the Free 50 (7 to 14 queries, the plan detection once an
  hour, one e-mail per admin); DO calls count against the separate 1,000 for Cloudflare services
  (developers.cloudflare.com/workers/platform/limits/).

### Alerts

- The platform admins (users with `is_platform_admin` and an e-mail address) get an e-mail
  through Resend (`EMAIL_FROM`, the mailer of ADR 0034) when the worst share crosses **50 %**
  (`LIMIT_NOTICE_RATIO`), **70 %** (`LIMIT_WARN_RATIO`) and the **brake's share** (90 %,
  `LIMIT_CRITICAL_RATIO`, when the brake is off). Each level is sent **once per UTC day**:
  `limits_alerts` remembers the day and the levels sent. Levels reached together are one e-mail
  (the highest). The brake engaging is always its own e-mail. On Paid with a USD cap, the share of
  the cap counts too. The e-mail follows the admin's language (English or Portuguese) and says the
  figures are account-wide.

### Brake

- **Setting** (`limits_brake`, admin panel, audited): on by default, at **80 %** (50 to 95 %), with
  an **off switch** that warns what it gives up. On **Workers Free** the share applies to each
  daily free limit. On **Workers Paid** the admin picks the budget: the same share of the month's
  included amounts (on by default; engaged until the month turns over) and/or a **USD-per-day
  overage cap** (today's part of the cycle's overage at `PAID_USD_PER_MILLION` list prices: the
  cycle's overage minus what it was before today; engaged until 00:00 UTC) and/or a **USD
  per-cycle overage cap** (engaged until the cycle ends). See "Amendment".
- **State** (`limits_brake_state`): engaged (since, by which metric and share, by the monitor or an
  admin, until when) or not, and, after a release by hand, until when the monitor may not engage it
  again.
- **When any metric reaches it**, the Worker refuses everything that would wake a Durable Object:
  - `/ws/rooms`, `/ws/spaces`, `/ws/hub` are refused before anything else runs, as when Cloudflare
    refuses (ADR 0044): the upgrade is accepted, gets `error { code: do_quota_exceeded, reason:
limits_brake }` and is closed with **1013**, reason `limits_brake`;
  - API handlers run with bindings whose DO namespaces throw (`apps/api/src/usage/brake-guard.ts`),
    so exactly the routes that reach an object answer **503 `do_quota_exceeded`** with `reason:
limits_brake`, `releasesAt` and `Retry-After` (seconds to the release). Login, `/api/me`, the
    admin panel and every D1-only route keep working, so the admin can see and release the brake.
    A change already saved in D1 (a role change that also notifies the room) stays saved; the
    objects read it again when they next wake, as after a refusal by Cloudflare.
  - The same code keeps old clients and the helper working unchanged (same wait: 15 minutes,
    with jitter; the helper's hub, room-resume and thumbnail loops honour it as the TS client
    does); the reason lets the web and the app say "Paused by this instance's limits brake"
    instead of Cloudflare's copy.
  - **The check costs no DO request and no D1 read per request**: each isolate keeps a copy of the
    state, read from D1 at most every 30 s (`BRAKE_CACHE_MS`). A failed read keeps the last copy:
    D1 not answering never stops the app.
- **Live objects go dormant.** When the monitor (or an admin) engages the brake, it tells the
  objects that may be awake to sleep (`brakeSleep`): each closes its sockets with 1013 / reason
  `limits_brake`, deletes its alarm and sets none until the release. They are found from D1 state
  the app already keeps, without waking anything to ask: rooms with a stream started in the last
  24 hours and quick rooms still open (at most 20), spaces of those streams (10), and hubs of people
  seen in the last 24 hours (10). That is a few D1 rows read and **at most 40 DO requests per
  engagement**. Anything missed stops by itself: a room and a space check the brake at the start
  of every alarm, and a room, a space and a hub at every
  message (the isolate's copy, read from D1 at most once a minute; `brakeStops` in
  `do/limits-brake.ts`), so a looping alarm runs once more and stops, and a looping client is
  closed with 1013 at its next message.
- **Release.** Automatically at the engagement's `until`: the next 00:00 UTC, or the end of the
  billing cycle for the Paid cycle budgets. The Worker honours `until` by itself, so the release
  does not wait for the next run. The platform admin can release it by hand (the trigger that
  engaged it is then held back until the next 00:00 UTC, and only that one: see "Amendment";
  alerts still arrive) and engage it by hand (until the next 00:00 UTC or a release). Turning the
  brake off releases it. Each is audited (`platform.limits_brake.*`).

### Admin panel

Above the Cloudflare limits panel, a **Limits brake** card: the state (armed, engaged since when
and by which figure, released for today, off) with Release or Engage now (confirmed); the stored
snapshot, each limit's share against the brake's; the setting (the share, the Paid budget, the
off switch with its warning). There are no admin screens in the mobile app; it shows the brake's
copy in rooms.

## Consequences

- A bug can use up at most the brake's share (80 % by default) of a daily limit before the
  instance stops itself, plus what 5 minutes and the analytics lag let through. The other 20 % are
  left to the account's other projects.
- The cron runs three times as often (288 a day), and its Workers Logs invocation events go from about
  10 to 29 a day at the default 0.1 sampling.
- A room, space or hub that is busy with sockets nobody uses is not refused until it next wakes.
  Idle hibernated sockets cost nothing (pings are answered by the runtime).
- On Workers Paid the budget follows the account's billing cycle (see "Amendment"). Cloudflare's
  own **billing usage notifications** (Notifications, "Usage Based Billing") and its spend caps
  are recommended on Paid as further nets, below which this brake must act.
- The per-object circuit breaker inside the objects (ADR 0053) stops a single object that loops;
  this brake stops the whole instance when the account-wide totals near a limit. They are
  independent: either one sleeping an object is enough.

## Amendment (2026-12-03): the billing cycle, a per-cycle cap, the release rule

A review after the production account moved to Workers Paid with Cloudflare spend caps of $5
(Workers) and $2 (Durable Objects) found that the brake could not be relied on to act before them:

- **The window was the calendar month, the bill is the billing cycle.** Cloudflare's included
  amounts and its spend caps run from the account's renewal day (the 11th on the production
  account), not the 1st. From the 1st to the day before renewal the brake started from zero while
  Cloudflare was still counting the cycle that began the month before: blind to it. A runaway of
  1,000 Durable Object rows written a second ($3.60 an hour) reaches a $2 cap in about 33 minutes,
  while the brake would have needed about 11 hours to see 80 % of a fresh calendar month.
- **The USD-per-day cap could not bound a cycle**: it re-arms every day, and while the included
  share is on it never fires (any overage means a share past 100 %, which the share catches first).
- **A release by hand held back everything**, the USD cap included, for the rest of the day.
- **Nobody heard when the monitor went blind** (no figures: a revoked permission, an outage), and
  the Worker's CPU time, which the Workers spend cap counts, was not watched.

Decisions:

- **The billing cycle is discovered, not configured.** Each instance's account renews on its own
  day, so the monitor reads the current period of the account's Workers Paid subscription
  (`current_period_start`/`current_period_end` in GET `/accounts/:id/subscriptions`, Billing Read:
  the call that already detects the plan, cached an hour). Seen on the production account:
  `workers_paid`, a monthly period from 2026-11-11 to 2026-12-11, the account's renewal day rather
  than the day Workers Paid was bought. The cycle is, in order: the detected period (moved on month
  by month from its start day if it goes stale), the admin's reset day (`cycleResetDay`, the
  Realtime budget's setting; 1 means the calendar month), the calendar month. The snapshot and the
  admin APIs say which (`detected`, `manual`, `calendar`) and the cycle's days.
- On Workers Paid the brake reads the **cycle so far** against the included amounts, releases a
  cycle engagement **at the cycle's end**, and computes today's overage within it. The detected
  cycle is stored (`billing_cycle`, written only when it changes) so the **Realtime budget**
  (ADR 0037) follows the same cycle. On Workers Free nothing changes: daily limits, the admin's day
  for the Realtime budget, no subscription call when the plan is chosen as Free.
- **A USD cap per billing cycle** (`paid.usdPerCycle`, off by default, up to $100,000): when the
  cycle's overage at list prices reaches it, the brake engages until the cycle ends. It is the cap
  that matches Cloudflare's own: set it below the smallest spend cap. The per-day cap stays.
- **The Worker's CPU time** (`workerCpuMs`, `cpuTimeUs` on `workersInvocationsAdaptive`) is a
  Workers Paid figure: 30 million ms included per cycle, then $0.02 a million. It is read only on
  Paid.
- **A release by hand holds back only the trigger that engaged the brake** (its figure and window)
  until the next 00:00 UTC; releases the same day add up. Any other figure, and the USD caps, still
  engage it. Releasing an engagement made by hand holds nothing back. The same rule applies on
  Workers Free.
- **A blind monitor alerts.** After 6 runs in a row (30 minutes) without a single figure, the
  platform admins get one e-mail a day saying the brake cannot engage by itself; the snapshot keeps
  `noDataSince` and `blindRuns`.
- **Workers Logs are priced by volume** since 2026-12-01 (Free 0.5 GB a day, Paid 50 GB per cycle
  then $0.25 per GB). The panel still estimates events and counts each as 2,500 bytes, which keeps
  the Free threshold at the 200,000 events it used.

Recommended on Workers Paid with spend caps of $5 (Workers) and $2 (Durable Objects): share 80 %,
the included share on, $0.05 a day, $1.50 a cycle (docs/self-host.md, "Recommended values on
Workers Paid").
