// SPDX-License-Identifier: AGPL-3.0-only
import { type BillingCycle, cycleOf, resolveCycle, type ResolvedCycle } from '@openlive/usage';
import {
  FREE_TIER_DAILY,
  LIMIT_METRICS,
  type LimitMetric,
  LOG_EVENT_BYTES,
  logEvents,
  LOGS_FREE_DAILY,
  LOGS_FREE_DAILY_GB,
  LOGS_PAID_INCLUDED_GB,
  LOGS_PAID_MONTHLY_INCLUDED,
  LOGS_PAID_USD_PER_GB,
  LOGS_PAID_USD_PER_MILLION,
  PAID_METRICS,
  PAID_MONTHLY_INCLUDED,
  PAID_USD_PER_MILLION,
  type PaidMetric,
} from './free-tier';
import { GRAPHQL_ENDPOINT } from './realtime-usage';

// The admin's "Cloudflare limits" panel (docs/adr/0044): the use of each Workers Free daily limit
// today (UTC) and over the last 24 hours, and, on Workers Paid, the month's use against the
// included amounts with the overage at list prices. Figures come from Cloudflare's GraphQL Analytics
// API with the instance's CLOUDFLARE_API_TOKEN (Account Analytics: Read, the usage cron's token);
// the plan from the account's subscriptions (Billing Read) or the admin's choice. Every figure is
// its own query, so a dataset or field the API does not expose for the account leaves only that
// row "not available" with Cloudflare's own message, never a made-up zero. The token is a
// parameter: nothing here reads secrets.
//
// Cloudflare documents that "Daily free limits reset at 00:00 UTC"
// (developers.cloudflare.com/durable-objects/platform/pricing/), but on 2026-10-29 production
// was still refused rows written well after 00:00 UTC, as others report on the Cloudflare
// Community. So the panel shows both windows and the copy says the limit frees up within 24 hours
// rather than promising midnight (docs/adr/0044, "When the limit is reached").

export const ANALYTICS_PERMISSION = 'Account Analytics: Read';
export const BILLING_PERMISSION = 'Billing Read';
export const SUBSCRIPTIONS_ENDPOINT = (accountId: string) =>
  `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/subscriptions`;

/**
 * Where each figure comes from: dataset, sum field and the time dimension that filters a window
 * shorter than a day. Datasets from developers.cloudflare.com/durable-objects/observability/
 * metrics-and-analytics/, /d1/observability/metrics-analytics/ and /analytics/graphql-api/
 * tutorials/querying-workers-metrics/ (which filters workersInvocationsAdaptive on `datetime`).
 * The DO docs name no rows or duration fields; `rowsRead`, `rowsWritten` and `duration` (GB-s) on
 * durableObjectsPeriodicGroups are what public Cloudflare usage scripts query. The D1 docs filter
 * on `date` only, so the last 24 hours of D1 go by `datetimeHour` (whole hours: up to 25 h).
 * The Worker's CPU time is `cpuTimeUs` on workersInvocationsAdaptive, in microseconds (`scale`
 * turns it into ms).
 */
export const METRIC_SOURCES = {
  doRowsWritten: {
    dataset: 'durableObjectsPeriodicGroups',
    field: 'rowsWritten',
    time: 'datetime',
  },
  doRowsRead: { dataset: 'durableObjectsPeriodicGroups', field: 'rowsRead', time: 'datetime' },
  doRequests: {
    dataset: 'durableObjectsInvocationsAdaptiveGroups',
    field: 'requests',
    time: 'datetime',
  },
  doDuration: { dataset: 'durableObjectsPeriodicGroups', field: 'duration', time: 'datetime' },
  d1RowsWritten: {
    dataset: 'd1AnalyticsAdaptiveGroups',
    field: 'rowsWritten',
    time: 'datetimeHour',
  },
  d1RowsRead: { dataset: 'd1AnalyticsAdaptiveGroups', field: 'rowsRead', time: 'datetimeHour' },
  workerRequests: { dataset: 'workersInvocationsAdaptive', field: 'requests', time: 'datetime' },
  workerCpuMs: {
    dataset: 'workersInvocationsAdaptive',
    field: 'cpuTimeUs',
    time: 'datetime',
    scale: 0.001,
  },
} as const satisfies Record<
  PaidMetric,
  { dataset: string; field: string; time: 'datetime' | 'datetimeHour'; scale?: number }
>;

export const WORKERS_PLANS = ['detect', 'free', 'paid'] as const;
export type WorkersPlanSetting = (typeof WORKERS_PLANS)[number];
export type WorkersPlan = 'free' | 'paid';

/**
 * Why a figure or the plan is not known. `detail` is what Cloudflare said (a GraphQL error
 * message, an HTTP status), shown to the platform admin as is.
 */
export type Unavailable = (
  | { reason: 'not_configured'; missing: string[] }
  | { reason: 'permission'; permission: string }
  | { reason: 'not_exposed' }
  | { reason: 'failed' }
) & { detail?: string };

/**
 * A figure. `empty`: Cloudflare answered with no rows for the window, which it does when nothing
 * happened yet (or its analytics lag behind, a few minutes), so the panel says so next to the 0.
 */
export type Figure = { used: number; empty?: true } | ({ used: null } & Unavailable);

export type LimitWindow = 'today' | 'last24h' | 'month';

/** One GraphQL query and what came back, for the panel's "raw response" disclosure. */
export interface QueryTrace {
  metric: PaidMetric;
  window: LimitWindow;
  query: string;
  variables: { since: string; until?: string };
  /** HTTP status; null when the request itself failed. */
  status: number | null;
  /** The response body, cut at RAW_RESPONSE_MAX characters. */
  response: string;
}

export const RAW_RESPONSE_MAX = 2_000;

export interface PlanInfo {
  /** The admin's choice (platform_settings `workers_plan`), detect by default. */
  setting: WorkersPlanSetting;
  /** What the account's subscriptions say; null when they could not be read. */
  detected: WorkersPlan | null;
  /** Why detection did not answer (with `detect` and no answer, the panel asks the admin). */
  detection: Unavailable | null;
  /** The plan the panel uses: the setting, or the detected one; null when unknown. */
  effective: WorkersPlan | null;
  /**
   * The current billing period of the account's Workers Paid subscription (UTC days), when the
   * subscriptions could be read and list one; null otherwise (and always on Workers Free).
   */
  detectedCycle: BillingCycle | null;
}

/**
 * Workers Logs events (docs/adr/0047). The GraphQL API documents no dataset for them, so they are
 * estimated: the Worker's and the Durable Objects' invocations (requests, cron runs, WebSocket
 * messages and alarms) times the head sampling rate. Console lines add to it; the app keeps those
 * to warnings and errors, so they are left out. Past the free limit Cloudflare keeps 1 % of the
 * logs for the rest of the day; nothing else is refused.
 */
export interface LogsEstimate {
  /** head_sampling_rate as the setup deployed it (LOG_SAMPLING_RATE). */
  sampling: number;
  today: Figure;
  last24h: Figure;
  month: Figure | null;
  /** The limits below in estimated events, each counted as `bytesPerEvent`. */
  freeDaily: number;
  paidMonthly: number;
  paidUsdPerMillion: number;
  /** Cloudflare's own terms since 2026-12-01: GB ingested. */
  bytesPerEvent: number;
  freeDailyGb: number;
  paidIncludedGb: number;
  paidUsdPerGb: number;
}

/** Estimated log events from the invocation figures; unknown when either figure is. */
export function logsFigure(figures: Record<LimitMetric, Figure>, sampling: number): Figure {
  const { workerRequests: worker, doRequests: objects } = figures;
  if (worker.used === null) return worker;
  if (objects.used === null) return objects;
  return { used: Math.round(logEvents(worker.used + objects.used, 0, sampling)) };
}

export interface LimitsReport {
  plan: PlanInfo;
  /** When the figures were read (they lag Cloudflare by a few minutes). */
  fetchedAt: number;
  /** The next 00:00 UTC, when Cloudflare documents that the free limits reset. */
  resetsAt: number;
  /** Today (UTC) for every metric, against FREE_TIER_DAILY. */
  today: Record<LimitMetric, Figure>;
  /** The 24 hours before `fetchedAt` (D1: from the start of that hour), against FREE_TIER_DAILY. */
  last24h: Record<LimitMetric, Figure>;
  /**
   * On Workers Paid: the billing cycle so far, against PAID_MONTHLY_INCLUDED. `start`/`end` are
   * the cycle's UTC days and `source` where they came from (the subscription, the admin's reset
   * day or the calendar month).
   */
  month: {
    start: string;
    end: string;
    source: ResolvedCycle['source'];
    figures: Record<PaidMetric, Figure>;
    overageUsd: number;
  } | null;
  limits: {
    freeDaily: typeof FREE_TIER_DAILY;
    paidMonthly: typeof PAID_MONTHLY_INCLUDED;
    paidUsdPerMillion: typeof PAID_USD_PER_MILLION;
  };
  logs: LogsEstimate;
  /** Every query and its raw answer (the endpoint is the platform admin's only). */
  debug: QueryTrace[];
}

/**
 * The query of one figure. `date` filters whole UTC days from `$since` (a Date); `datetime` and
 * `datetimeHour` filter `$since`..`$until` (Times).
 */
export function limitQuery(
  dataset: string,
  field: string,
  by: 'date' | 'datetime' | 'datetimeHour' = 'date',
): string {
  const vars = by === 'date' ? '$since: Date!' : '$since: Time!, $until: Time!';
  const filter = by === 'date' ? 'date_geq: $since' : `${by}_geq: $since, ${by}_leq: $until`;
  return `query Limits($account: string!, ${vars}) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      groups: ${dataset}(limit: 10000, filter: { ${filter} }) {
        sum { ${field} }
      }
    }
  }
}`;
}

/** A window of one query: `date` from a UTC day, or a time range. */
type Range = { window: LimitWindow; since: string; until?: string };

type GraphQLAnswer = {
  data?: {
    viewer?: {
      accounts?: { groups?: { sum?: Record<string, unknown> | null }[] | null }[] | null;
    } | null;
  } | null;
  errors?: { message?: string; path?: unknown; extensions?: unknown }[] | null;
};

// Error messages from developers.cloudflare.com/analytics/graphql-api/errors/: authorization
// ("Unauthorized", "not authorized for that account", "does not have access to the path") and
// parsing ("unknown field", "error parsing args", "query contains error", selections).
const PERMISSION_TEXT = /unauthori[sz]ed|not authori[sz]ed|does not have access|permission/i;
const NOT_EXPOSED_TEXT = /unknown (field|arg)|error parsing|query contains error|selections/i;

/**
 * What a GraphQL answer says about one figure. Cloudflare answers a refused query with an
 * `errors` list, on a 200 or on a 4xx status (400 for an unknown field or a time range the
 * dataset does not allow, 403 for a missing permission, 429 for its rate limit), and a window
 * without data with an empty group list.
 */
export function figureFromAnswer(json: GraphQLAnswer, field: string, status = 200): Figure {
  if (json.errors?.length) {
    const detail = json.errors.map((e) => e.message ?? JSON.stringify(e)).join('; ');
    if (status === 401 || status === 403 || PERMISSION_TEXT.test(detail)) {
      return { used: null, reason: 'permission', permission: ANALYTICS_PERMISSION, detail };
    }
    if (NOT_EXPOSED_TEXT.test(detail)) return { used: null, reason: 'not_exposed', detail };
    return { used: null, reason: 'failed', detail };
  }
  if (status === 401 || status === 403) {
    return {
      used: null,
      reason: 'permission',
      permission: ANALYTICS_PERMISSION,
      detail: `HTTP ${status}`,
    };
  }
  if (status < 200 || status > 299) {
    return { used: null, reason: 'failed', detail: `HTTP ${status}` };
  }
  const accounts = json.data?.viewer?.accounts;
  if (!accounts?.length) {
    return {
      used: null,
      reason: 'failed',
      detail: 'no account in the answer: check CLOUDFLARE_ACCOUNT_ID and the token’s account',
    };
  }
  const groups = accounts[0]?.groups;
  if (!Array.isArray(groups)) {
    return { used: null, reason: 'failed', detail: 'the dataset is missing from the answer' };
  }
  if (groups.length === 0) return { used: 0, empty: true };
  let used = 0;
  for (const group of groups) {
    const value = group.sum?.[field];
    if (value === undefined || value === null) {
      return {
        used: null,
        reason: 'not_exposed',
        detail: `sum.${field} is missing from the answer`,
      };
    }
    const n = Number(value);
    if (!Number.isFinite(n)) {
      return {
        used: null,
        reason: 'failed',
        detail: `sum.${field} is not a number: ${String(value)}`,
      };
    }
    used += n;
  }
  return { used };
}

/** One figure over one window, and the trace of its query. */
async function readFigure(
  token: string,
  accountId: string,
  range: Range,
  metric: PaidMetric,
  fetchFn: typeof fetch,
): Promise<{ figure: Figure; trace: QueryTrace }> {
  const source: { dataset: string; field: string; time: string; scale?: number } =
    METRIC_SOURCES[metric];
  const { dataset, field } = source;
  const time = source.time as 'datetime' | 'datetimeHour';
  const query = limitQuery(dataset, field, range.until === undefined ? 'date' : time);
  const variables =
    range.until === undefined
      ? { since: range.since }
      : {
          since: time === 'datetimeHour' ? floorToHour(range.since) : range.since,
          until: range.until,
        };
  const trace: QueryTrace = {
    metric,
    window: range.window,
    query,
    variables,
    status: null,
    response: '',
  };
  try {
    const res = await fetchFn(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { account: accountId, ...variables } }),
    });
    trace.status = res.status;
    const text = await res.text();
    trace.response = text.slice(0, RAW_RESPONSE_MAX);
    let json: GraphQLAnswer;
    try {
      json = JSON.parse(text) as GraphQLAnswer;
    } catch {
      // A proxy or an outage page: the status and the start of the body.
      json = { errors: [{ message: `HTTP ${res.status}: ${text.slice(0, 200)}` }] };
    }
    const figure = figureFromAnswer(json, field, res.status);
    return { figure: scaled(figure, source.scale), trace };
  } catch (error) {
    console.warn('limits: graphql query failed', error);
    const detail = error instanceof Error ? error.message : String(error);
    trace.response = detail;
    return { figure: { used: null, reason: 'failed', detail }, trace };
  }
}

/** A figure in the metric's unit (the CPU time comes in microseconds). */
function scaled(figure: Figure, scale: number | undefined): Figure {
  return scale === undefined || figure.used === null
    ? figure
    : { ...figure, used: figure.used * scale };
}

/** The start of the hour of an ISO time, for `datetimeHour` filters. */
function floorToHour(iso: string): string {
  const hour = 3_600_000;
  return new Date(Math.floor(Date.parse(iso) / hour) * hour).toISOString();
}

/**
 * Every metric over one window (one GraphQL query each), and their traces: the daily limits, or
 * with `PAID_METRICS` also the Workers Paid-only figures.
 */
export async function readFigures<M extends PaidMetric = LimitMetric>(
  config: { token: string; accountId: string },
  range: Range,
  fetchFn: typeof fetch,
  metrics: readonly M[] = LIMIT_METRICS as readonly PaidMetric[] as readonly M[],
): Promise<{ figures: Record<M, Figure>; traces: QueryTrace[] }> {
  const read = await Promise.all(
    metrics.map((m) => readFigure(config.token, config.accountId, range, m, fetchFn)),
  );
  return {
    figures: Object.fromEntries(metrics.map((m, i) => [m, read[i]?.figure])) as Record<M, Figure>,
    traces: read.map((r) => r.trace),
  };
}

/** What the subscriptions say: the plan, and on Workers Paid its current billing period. */
export type Detection = { plan: WorkersPlan; cycle: BillingCycle | null };

/** A subscription as GET /accounts/:id/subscriptions lists it (the fields used here). */
type Subscription = {
  state?: string;
  current_period_start?: string | null;
  current_period_end?: string | null;
  rate_plan?: { id?: string; public_name?: string };
};

/**
 * The account's Workers plan from GET /accounts/:id/subscriptions (Billing Read). The docs list
 * no rate plan id for Workers Paid, so a live subscription whose plan id or public name mentions
 * Workers and paid (or bundled, standard, unbound: the usage models it had) counts as Paid; a
 * readable list without one means Free. The Workers Paid subscription's `current_period_start`
 * and `current_period_end` are the billing cycle its included amounts and Cloudflare's spend caps
 * follow (seen on a real account on 2026-12-03: `workers_paid`, state `Paid`, a monthly period
 * from 2026-11-11T00:00:00Z to 2026-12-11T00:00:00Z, the day the account renews, not the day
 * Workers Paid was bought).
 */
export async function detectWorkersPlan(
  token: string,
  accountId: string,
  fetchFn: typeof fetch = fetch,
): Promise<Detection | Unavailable> {
  try {
    const res = await fetchFn(SUBSCRIPTIONS_ENDPOINT(accountId), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 || res.status === 403) {
      return { reason: 'permission', permission: BILLING_PERMISSION };
    }
    if (!res.ok) return { reason: 'failed', detail: `HTTP ${res.status}` };
    const json = (await res.json()) as { success?: boolean; result?: Subscription[] | null };
    if (!Array.isArray(json.result)) {
      return { reason: 'failed', detail: 'no result list in the subscriptions answer' };
    }
    const paid = json.result.filter(isWorkersPaid);
    if (paid.length === 0) return { plan: 'free', cycle: null };
    return { plan: 'paid', cycle: paid.map(periodOf).find((c) => c !== null) ?? null };
  } catch (error) {
    console.warn('limits: subscriptions request failed', error);
    return { reason: 'failed', detail: error instanceof Error ? error.message : String(error) };
  }
}

const ENDED_STATES = new Set(['cancelled', 'expired', 'failed']);

/** A subscription's current period as UTC days, or null when it has none. */
function periodOf(s: Subscription): BillingCycle | null {
  const day = (v: unknown) => {
    const t = typeof v === 'string' ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
  };
  return cycleOf({ start: day(s.current_period_start), end: day(s.current_period_end) });
}

function isWorkersPaid(s: Subscription): boolean {
  if (ENDED_STATES.has((s.state ?? '').toLowerCase())) return false;
  const name = `${s.rate_plan?.id ?? ''} ${s.rate_plan?.public_name ?? ''}`.toLowerCase();
  return /workers/.test(name) && /paid|bundled|standard|unbound/.test(name);
}

/**
 * USD beyond the included amounts, at list prices; unknown (or missing) figures count as nothing.
 * With `logs`, the cycle's estimated log events too.
 */
export function overageUsd(
  figures: Record<LimitMetric, Figure> & Partial<Record<PaidMetric, Figure>>,
  logs?: Figure,
): number {
  let usd = 0;
  for (const m of PAID_METRICS) {
    const used = figures[m]?.used ?? null;
    if (used === null) continue;
    usd += (Math.max(0, used - PAID_MONTHLY_INCLUDED[m]) / 1_000_000) * PAID_USD_PER_MILLION[m];
  }
  if (logs?.used != null) {
    const over = Math.max(0, logs.used - LOGS_PAID_MONTHLY_INCLUDED);
    usd += (over / 1_000_000) * LOGS_PAID_USD_PER_MILLION;
  }
  return usd;
}

const DAY_MS = 86_400_000;

/** The next 00:00 UTC after `now`. */
export function nextUtcMidnight(now: number): number {
  return (Math.floor(now / DAY_MS) + 1) * DAY_MS;
}

/** Figures are cached this long per isolate, so the panel does not spend requests itself. */
export const LIMITS_CACHE_MS = 5 * 60_000;
/** The plan detection is cached longer: it changes when the admin changes plans. */
const PLAN_CACHE_MS = 60 * 60_000;
let figuresCache: {
  at: number;
  key: string;
  value: Omit<LimitsReport, 'plan' | 'logs'>;
} | null = null;
let planCache: { at: number; value: Detection | Unavailable } | null = null;

/** For tests: forget the cached figures and plan. */
export function resetLimitsCache(): void {
  figuresCache = null;
  planCache = null;
}

/** The subscriptions' answer, cached PLAN_CACHE_MS per isolate. */
async function detection(
  token: string,
  accountId: string,
  now: number,
  fetchFn: typeof fetch,
): Promise<Detection | Unavailable> {
  if (!planCache || now - planCache.at >= PLAN_CACHE_MS || now < planCache.at) {
    planCache = { at: now, value: await detectWorkersPlan(token, accountId, fetchFn) };
  }
  return planCache.value;
}

/**
 * The plan the panel and the limits monitor use: the admin's setting, or the account's detected
 * plan (cached an hour per isolate); null when neither answers. The billing cycle is read from the
 * same answer whenever the plan may be Paid: detected, or chosen as Paid by the admin (a token
 * without Billing Read then leaves it unknown, and the callers fall back). Choosing Free asks
 * Cloudflare nothing, as before.
 */
export async function resolvePlan(
  token: string,
  accountId: string,
  setting: WorkersPlanSetting,
  now: number,
  fetchFn: typeof fetch = fetch,
): Promise<PlanInfo> {
  if (setting === 'free') {
    return { setting, detected: null, detection: null, effective: 'free', detectedCycle: null };
  }
  const value = await detection(token, accountId, now, fetchFn);
  const detected = 'plan' in value ? value.plan : null;
  const effective = setting === 'paid' ? 'paid' : detected;
  return {
    setting,
    detected,
    detection: 'plan' in value ? null : value,
    effective,
    detectedCycle: effective === 'paid' && 'plan' in value ? value.cycle : null,
  };
}

/**
 * The billing cycle the Paid figures are read against: the detected one, else the last one
 * detected (`stored`), else the admin's reset day, else the calendar month.
 */
export function paidCycle(
  plan: PlanInfo,
  stored: BillingCycle | null,
  manualDay: number | null,
  now: number,
): ResolvedCycle {
  return resolveCycle(new Date(now), plan.detectedCycle ?? stored, manualDay);
}

export async function loadLimits(
  config: {
    token: string | undefined;
    accountId: string | undefined;
    logSampling?: number;
    /** The admin's billing cycle reset day (platform settings), the fallback of the detection. */
    manualCycleDay?: number | null;
    /** The cycle the monitor detected last (platform_settings `billing_cycle`). */
    storedCycle?: BillingCycle | null;
  },
  setting: WorkersPlanSetting,
  now: number = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<LimitsReport> {
  const { token, accountId } = config;
  const sampling = config.logSampling ?? 1;
  const resetsAt = nextUtcMidnight(now);
  const limits = {
    freeDaily: FREE_TIER_DAILY,
    paidMonthly: PAID_MONTHLY_INCLUDED,
    paidUsdPerMillion: PAID_USD_PER_MILLION,
  };
  if (!token || !accountId) {
    const missing = Object.entries({
      CLOUDFLARE_API_TOKEN: token,
      CLOUDFLARE_ACCOUNT_ID: accountId,
    })
      .filter(([, value]) => !value)
      .map(([name]) => name);
    const unknown: Figure = { used: null, reason: 'not_configured', missing };
    const detection: Unavailable = { reason: 'not_configured', missing };
    const effective = setting === 'detect' ? null : setting;
    const today = Object.fromEntries(LIMIT_METRICS.map((m) => [m, unknown])) as Record<
      LimitMetric,
      Figure
    >;
    return {
      plan: { setting, detected: null, detection, effective, detectedCycle: null },
      fetchedAt: now,
      resetsAt,
      today,
      last24h: today,
      month: null,
      limits,
      logs: logsReport(sampling, today, today, null),
      debug: [],
    };
  }
  // The detection runs even with the plan chosen by hand, as before (the panel shows both).
  const value = await detection(token, accountId, now, fetchFn);
  const detected = 'plan' in value ? value.plan : null;
  const effective = setting === 'detect' ? detected : setting;
  const plan: PlanInfo = {
    setting,
    detected,
    detection: 'plan' in value ? null : value,
    effective,
    detectedCycle: effective === 'paid' && 'plan' in value ? value.cycle : null,
  };

  const day = new Date(now).toISOString().slice(0, 10);
  const cycle = paidCycle(plan, config.storedCycle ?? null, config.manualCycleDay ?? null, now);
  const key = `${day}|${effective === 'paid'}|${cycle.start}`;
  if (!figuresCache || figuresCache.key !== key || now - figuresCache.at >= LIMITS_CACHE_MS) {
    const auth = { token, accountId };
    const [today, last24h, month] = await Promise.all([
      readFigures(auth, { window: 'today', since: day }, fetchFn),
      readFigures(
        auth,
        {
          window: 'last24h',
          since: new Date(now - DAY_MS).toISOString(),
          until: new Date(now).toISOString(),
        },
        fetchFn,
      ),
      effective === 'paid'
        ? readFigures(auth, { window: 'month', since: cycle.start }, fetchFn, PAID_METRICS)
        : null,
    ]);
    figuresCache = {
      at: now,
      key,
      value: {
        fetchedAt: now,
        resetsAt,
        today: today.figures,
        last24h: last24h.figures,
        month: month
          ? {
              start: cycle.start,
              end: cycle.end,
              source: cycle.source,
              figures: month.figures,
              overageUsd: overageUsd(month.figures, logsFigure(month.figures, sampling)),
            }
          : null,
        limits,
        debug: [...today.traces, ...last24h.traces, ...(month?.traces ?? [])],
      },
    };
  }
  const { today, last24h, month } = figuresCache.value;
  return {
    plan,
    ...figuresCache.value,
    resetsAt,
    logs: logsReport(sampling, today, last24h, month?.figures ?? null),
  };
}

function logsReport(
  sampling: number,
  today: Record<LimitMetric, Figure>,
  last24h: Record<LimitMetric, Figure>,
  month: Record<LimitMetric, Figure> | null,
): LogsEstimate {
  return {
    sampling,
    today: logsFigure(today, sampling),
    last24h: logsFigure(last24h, sampling),
    month: month ? logsFigure(month, sampling) : null,
    freeDaily: LOGS_FREE_DAILY,
    paidMonthly: LOGS_PAID_MONTHLY_INCLUDED,
    paidUsdPerMillion: LOGS_PAID_USD_PER_MILLION,
    bytesPerEvent: LOG_EVENT_BYTES,
    freeDailyGb: LOGS_FREE_DAILY_GB,
    paidIncludedGb: LOGS_PAID_INCLUDED_GB,
    paidUsdPerGb: LOGS_PAID_USD_PER_GB,
  };
}
