# 0047. Workers Logs within the free tier: sampled invocations, no per-message lines

- Status: Accepted
- Date: 2026-10-28
- Source: Task O1; extends ADR 0044 (free-tier limits, the limits panel and the CI budgets)

## Context

On 2026-10-28 the Cloudflare dashboard of production (Workers Free) showed "Observability events
today 148,456 / 200,000" against "Requests today 13,285 / 100,000". `apps/api/wrangler.jsonc` had
`"observability": { "enabled": true }` with no sampling, so every invocation was logged. ADR 0044
cut Durable Object writes and requests and added the admin "Cloudflare limits" panel and the CI
budgets, but left log events out.

What the Cloudflare docs say, checked on 2026-10-28:

| Fact                                                                                                                                                                                                                          | Source                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| "Log Events Written": Workers Free 200,000 a day (3 days kept); Workers Paid 20 million a month included, then $0.60 a million (7 days kept)                                                                                  | developers.cloudflare.com/workers/platform/pricing/                |
| "Each Workers invocation returns a single invocation log"; logs are invocation logs, custom logs (`console`), errors and uncaught exceptions; the pricing examples count a request with one `console.log` as 2 logs           | developers.cloudflare.com/workers/observability/logs/workers-logs/ |
| `head_sampling_rate` (0 to 1, default 1) logs that share of requests, and "all logs within the context of the request are collected"                                                                                          | same                                                               |
| `invocation_logs = false` (under `observability.logs`) turns off invocation logs; there is no level filter and no "errors only" option                                                                                        | same; wrangler's config schema (`Observability`)                   |
| "After the limit is exceed, a 1% head-based sample will be applied for the remainder of the day"                                                                                                                              | same (limits table footnote)                                       |
| From 2026-12-01, logs and traces move to Observability pricing: Free 0.5 GB ingested a day, "Cloudflare stops ingesting new data when the account reaches its daily limit" until 00:00 UTC; Paid 50 GB a month, then $0.25/GB | developers.cloudflare.com/observability/pricing/                   |

What the docs do not say, and what this ADR assumes:

- **Durable Objects and WebSocket messages.** The Workers Logs page does not list them. A Durable
  Object runs in the Worker that defines it, under the same `observability` block, and each of
  its invocations (a fetch, an RPC call, an alarm, every WebSocket message delivered to a
  hibernating object) gets an invocation log. The dashboard's figures agree: 13,285 Worker
  requests and 148,456 events means about 135,000 events came from elsewhere, which only the
  objects' invocations (and console lines) can explain. Auto-answered pings
  (`setWebSocketAutoResponse`) do not wake the object and do not count.
- **The free limit.** The docs state the 1 % sample only under the 5 billion account limit; the
  200,000-a-day Free figure sits in the pricing table without its own consequence. Community
  reports of Free accounts past 200,000 describe the same 1 % sample and a dashboard notice. In
  every reading the limit thins the logs; **no request is refused**, unlike the Durable Object and
  D1 limits of ADR 0044.
- **No analytics field counts log events.** The GraphQL Analytics API documents no Workers Logs
  dataset, and the Observability pricing page points to Billable Usage on the dashboard only.

## Decision

- **Sample at 0.1 by default.** The template environment (`env.production` in
  `apps/api/wrangler.jsonc`) sets `"observability": { "enabled": true, "head_sampling_rate": 0.1 }`.
  The observed day becomes about 14,800 events (7 % of the limit), and the measured normal group
  (below) about 240. A tenth leaves room for a day ten times busier than the one that reached
  74 %, while a problem that repeats still shows up in the logs within a few occurrences. Local
  development (top level) keeps every invocation; nothing leaves the machine there.
- **An instance setting.** `pnpm run setup -- --log-sampling <0..1>` stores `logSampling` in
  `apps/api/.instance.<env>.json` and renders it into the generated config's
  `observability.head_sampling_rate`, and into the `LOG_SAMPLING_RATE` var for the Worker's own
  estimate. An instance without the setting keeps the template's 0.1. The setup does not pick the
  rate from the Workers plan: it does not know the plan (ADR 0044: the panel detects or asks), and
  even Paid is billed per event; `--log-sampling 1` is the documented choice for Paid or for
  debugging.
- **Invocation logs stay on.** `invocation_logs = false` would leave only console lines, but the
  docs do not say whether uncaught exceptions still reach the logs without it, and there is no
  per-level or per-class (Durable Object) rate. Errors stay visible in full where it matters: the
  error metrics (`apps/api/src/metrics/errors.ts`, Analytics Engine, unsampled) count every `/api`
  error by code on the status page.
- **No log line per message, renewal or tick.** Of the 22 `console` calls in `apps/api/src`, all
  but two were already warnings or errors on failure paths. The two routine ones ran on every cron
  run (96 a day): the sweep summary now logs only when a sweep removed something or failed, and
  "usage cron: skipped, not configured" only on the first run after 00:00 UTC. `METRICS_LOG=1`
  (a line per data point) stays a local debugging switch. The CI harness counts console lines and
  holds them at **zero** in every scenario.
- **A CI budget.** `apps/api/test/write-counter.ts` counts console calls; `free-tier.test.ts`
  reports the scenarios' log events (Worker requests + Durable Object requests + WebSocket
  messages + console lines), unsampled and at 0.1, and `free-tier-budget.ts` holds them:
  `logEvents` per scenario, and `groupDayLogEvents` for the normal group's day (three hours plus 96
  cron runs, at 0.1) under 300, a test that also checks the budget stays under the free 200,000.
- **A row in the limits panel.** `GET /api/admin/limits` returns `logs`: the sampling rate and an
  **estimated** figure, (Worker requests + Durable Object requests) × the rate, from the two
  GraphQL figures the panel already reads (`workersInvocationsAdaptive` counts cron runs too;
  `durableObjectsInvocationsAdaptiveGroups` counts WebSocket messages). Console lines are left out
  (warnings and errors only). When either figure is unknown, so is the estimate, with its reason.
  The row is labelled "Estimated: Worker and Durable Object invocations × N % sampling", warns at
  70 % and 90 % like the others, and the note under the table says what 100 % means: Cloudflare
  keeps 1 % of the logs until 00:00 UTC and Openlive keeps working; it also names the
  1 December 2026 change. On Paid the row shows the month against 20 million and its overage at
  $0.60 a million, which the month's overage total includes. Since task L2 (ADR 0044, "Reset seen
  to lag") the Free row also shows the estimate over the last 24 hours next to today (UTC): a
  Durable Objects block outlasted the documented 00:00 UTC reset, and the logs limit may behave
  the same.

## Results

`pnpm --filter @openlive/api exec vitest run test/free-tier.test.ts`:

| Scenario                     | Invocations + console lines (unsampled) | At 0.1 | Console lines |
| ---------------------------- | --------------------------------------- | ------ | ------------- |
| One hour of a room           | 502                                     | 50     | 0             |
| Normal group, one hour       | 766                                     | 77     | 0             |
| Normal group, day (3 h+cron) | 2,394                                   | 239    | 0             |
| A tab left open for 24 hours | 3,356                                   | 336    | 0             |

The harness's normal group is far quieter than the production day of 2026-10-28 (2,394 against
148,456 events unsampled; 111 against 13,285 Worker requests): that day had more people, tabs and
hours than the scenario. Either way, at 0.1 both fit the free limit with room to spare.

## Consequences

- Nine invocations in ten leave no log. An error that happens once may not be in Workers Logs;
  its count is on the status page, and `--log-sampling 1` brings full logs back while debugging.
- The panel's figure is an estimate. It can be below Cloudflare's own count (console lines,
  invocations the analytics miss) or above it (the sample is random); the dashboard's
  "Observability events" is the authority.
- From 2026-12-01 the free limit is 0.5 GB a day and ingestion stops at it. The panel still counts
  events: no per-event size is documented, so a byte estimate would be made up. Sampling cuts both
  measures alike. Revisit when Cloudflare documents a usage field or event sizes.
- PLANO.md is not edited by this task (out of bounds for workers).
