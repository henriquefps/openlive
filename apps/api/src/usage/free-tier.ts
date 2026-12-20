// SPDX-License-Identifier: AGPL-3.0-only

// Cloudflare's limits that this app can reach (docs/adr/0044), checked against the docs on
// 2026-10-28:
// - developers.cloudflare.com/durable-objects/platform/pricing/ (SQLite-backed objects).
//   Workers Free: requests 100,000/day ("HTTP requests, RPC sessions, WebSocket messages, and
//   alarm invocations"; a 20:1 ratio applies to incoming WebSocket messages for billing), duration
//   13,000 GB-s/day, rows read 5 million/day, rows written 100,000/day ("Each setAlarm() is billed
//   as a single row written"). Workers Paid: requests 1 million/month + $0.15/million, duration
//   400,000 GB-s/month + $12.50/million GB-s, rows read 25 billion/month + $0.001/million, rows
//   written 50 million/month + $1.00/million.
// - developers.cloudflare.com/d1/platform/pricing/: Free rows read 5 million/day, rows written
//   100,000/day; Paid 25 billion/month + $0.001/million read, 50 million/month + $1.00/million
//   written.
// - developers.cloudflare.com/workers/platform/limits/ and /pricing/: Free 100,000 requests/day;
//   Paid 10 million/month + $0.30/million (and a $5 monthly minimum). Paid also bills CPU time:
//   30 million CPU ms/month included + $0.02/million (checked 2026-12-03). Workers Free has no
//   daily CPU total, only 10 ms per invocation, so CPU is a Paid-only figure (PAID_METRICS).
// Free limits are hard caps that Cloudflare documents as resetting at 00:00 UTC: past one, every
// further operation of that kind fails until then. A block has been seen to outlast 00:00 UTC
// (docs/adr/0044, "Reset seen to lag"). Paid amounts are included each month and billed beyond.

export const LIMIT_METRICS = [
  'doRowsWritten',
  'doRowsRead',
  'doRequests',
  'doDuration',
  'd1RowsWritten',
  'd1RowsRead',
  'workerRequests',
] as const;
export type LimitMetric = (typeof LIMIT_METRICS)[number];

/** Workers Free: per day, hard caps. doDuration in GB-s. */
export const FREE_TIER_DAILY = {
  doRowsWritten: 100_000,
  doRowsRead: 5_000_000,
  doRequests: 100_000,
  doDuration: 13_000,
  d1RowsWritten: 100_000,
  d1RowsRead: 5_000_000,
  workerRequests: 100_000,
} as const satisfies Record<LimitMetric, number>;

/**
 * Workers Paid also counts these, against the included amounts of the billing cycle: the daily
 * limits plus the Worker's CPU time (ms), which Workers Free has no daily total for. They are read
 * only on Workers Paid, so a Free instance makes the same queries as before.
 */
export const PAID_METRICS = [...LIMIT_METRICS, 'workerCpuMs'] as const;
export type PaidMetric = (typeof PAID_METRICS)[number];

/** Workers Paid: included per billing cycle (Cloudflare says "monthly"). */
export const PAID_MONTHLY_INCLUDED = {
  doRowsWritten: 50_000_000,
  doRowsRead: 25_000_000_000,
  doRequests: 1_000_000,
  doDuration: 400_000,
  d1RowsWritten: 50_000_000,
  d1RowsRead: 25_000_000_000,
  workerRequests: 10_000_000,
  workerCpuMs: 30_000_000,
} as const satisfies Record<PaidMetric, number>;

/** Workers Paid: USD per million beyond the included amount (list prices). */
export const PAID_USD_PER_MILLION = {
  doRowsWritten: 1,
  doRowsRead: 0.001,
  doRequests: 0.15,
  doDuration: 12.5,
  d1RowsWritten: 1,
  d1RowsRead: 0.001,
  workerRequests: 0.3,
  workerCpuMs: 0.02,
} as const satisfies Record<PaidMetric, number>;

/** The admin panel warns from this share of a limit, and shows it as critical from the next. */
export const LIMIT_WARN_RATIO = 0.7;
export const LIMIT_CRITICAL_RATIO = 0.9;

// Workers Logs (docs/adr/0047), checked on 2026-12-03:
// - developers.cloudflare.com/observability/pricing/: since 2026-12-01 Workers Logs are billed by
//   volume as Observability: Workers Free ingests 0.5 GB a day (ingestion stops at the limit until
//   00:00 UTC; requests are not refused), Workers Paid includes 50 GB per billing cycle, then
//   $0.25 per GB. Storage (10 GB-month included on Paid, 7 days kept) is left out: it follows
//   ingestion.
// - developers.cloudflare.com/workers/observability/logs/workers-logs/: one invocation log per
//   invocation plus each console line; head_sampling_rate keeps that share of invocations with
//   all their logs.
// Cloudflare reports no log volume to the API, so the panel estimates events (invocations times
// the sampling) and turns the limits into events at LOG_EVENT_BYTES each. 2,500 bytes is on the
// large side for an invocation log, so the estimate reaches the limits early: on Free the
// 0.5 GB a day are 200,000 events, the limit the panel used before the change.

/** Bytes one log event is counted as (an invocation log with its fields; conservative). */
export const LOG_EVENT_BYTES = 2_500;
/** Workers Free: GB of logs ingested a day. */
export const LOGS_FREE_DAILY_GB = 0.5;
/** Workers Paid: GB of logs included per billing cycle, and USD per GB beyond. */
export const LOGS_PAID_INCLUDED_GB = 50;
export const LOGS_PAID_USD_PER_GB = 0.25;

/** The same limits in estimated events (the panel's unit). */
export const LOGS_FREE_DAILY = Math.floor((LOGS_FREE_DAILY_GB * 1e9) / LOG_EVENT_BYTES);
export const LOGS_PAID_MONTHLY_INCLUDED = Math.floor(
  (LOGS_PAID_INCLUDED_GB * 1e9) / LOG_EVENT_BYTES,
);
/** USD per million estimated events beyond the included amount. */
export const LOGS_PAID_USD_PER_MILLION = ((1e6 * LOG_EVENT_BYTES) / 1e9) * LOGS_PAID_USD_PER_GB;
/** The template's head_sampling_rate (wrangler.jsonc env.production). */
export const DEFAULT_LOG_SAMPLING = 0.1;

/** The sampling rate from LOG_SAMPLING_RATE; missing or invalid means everything is logged. */
export function logSamplingOf(value: string | undefined): number {
  const rate = value === undefined || value.trim() === '' ? NaN : Number(value);
  return rate >= 0 && rate <= 1 ? rate : 1;
}

/**
 * Log events an amount of work writes: an invocation log per invocation (a Worker request, a
 * cron run, a Durable Object request, WebSocket message or alarm) plus a line per console call,
 * of the sampled share.
 */
export function logEvents(invocations: number, consoleLines: number, sampling: number): number {
  return (invocations + consoleLines) * sampling;
}
