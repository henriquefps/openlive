// SPDX-License-Identifier: AGPL-3.0-only
// The limits monitor and brake (docs/adr/0054; PLANO 15 "Freios de custo"). A cron reads today's
// (UTC) Cloudflare figures for every limit in LIMIT_METRICS, and on Workers Paid the month's,
// stores the snapshot in platform_settings, e-mails the platform admins once per level per day,
// and engages the brake when a figure reaches the admin's share. While the brake is engaged the
// Worker refuses everything that would wake a Durable Object (503 / close 1013, the same answer
// as when Cloudflare refuses, with reason `limits_brake`) and the objects that are awake go
// dormant. It releases by itself at the next 00:00 UTC (or at the end of the billing cycle on a
// Paid cycle budget), and the platform admin can release or engage it by hand.
//
// On Workers Paid the "month" is the account's billing cycle, the window Cloudflare's included
// amounts and its spend caps (Spend Management) follow: detected from the Workers Paid
// subscription, else the admin's reset day, else the calendar month (cloudflare-limits.ts
// `paidCycle`).
//
// The figures are account-wide (every Worker of the Cloudflare account, not only Openlive), which
// is why the brake stops below 100 %: the account's other projects share the same daily limits.
//
// Everything here is pure or takes the database as a parameter; nothing reads secrets.

import { type BillingCycle, cycleOf, type ResolvedCycle } from '@openlive/usage';
import {
  FREE_TIER_DAILY,
  LIMIT_METRICS,
  LIMIT_WARN_RATIO,
  type LimitMetric,
  PAID_METRICS,
  PAID_MONTHLY_INCLUDED,
  PAID_USD_PER_MILLION,
  type PaidMetric,
} from './free-tier';
import { type Figure, nextUtcMidnight, type WorkersPlan } from './cloudflare-limits';

/** platform_settings keys: the admin's setting, the brake's state, the snapshot, the alerts sent. */
export const BRAKE_SETTING_KEY = 'limits_brake';
export const BRAKE_STATE_KEY = 'limits_brake_state';
export const SNAPSHOT_KEY = 'limits_snapshot';
export const ALERTS_KEY = 'limits_alerts';
/**
 * The billing cycle the monitor last detected from the account's Workers Paid subscription
 * (`{ start, end }` as UTC days, `{}` when none): the Realtime budget's cycle reads it too
 * (usage/quota.ts). Written only when it changes.
 */
export const BILLING_CYCLE_KEY = 'billing_cycle';
/** The Realtime budget's settings (db/platform.ts BUDGET_KEY): the admin's reset day. */
const BUDGET_KEY = 'budget';

/** The brake engages at this share of a limit unless the admin picks another. */
export const DEFAULT_BRAKE_PERCENT = 80;
export const BRAKE_PERCENT_MIN = 50;
export const BRAKE_PERCENT_MAX = 95;
/** The largest Paid overage a day the admin can set as the brake's cap (USD). */
export const PAID_USD_PER_DAY_MAX = 10_000;
/** The largest Paid overage per billing cycle the admin can set as the brake's cap (USD). */
export const PAID_USD_PER_CYCLE_MAX = 100_000;
/**
 * Monitor runs in a row without a single figure (the token lost its permission, the API is down)
 * before the platform admins are e-mailed: 6 runs, 30 minutes. While blind the brake cannot
 * engage by itself.
 */
export const BLIND_RUNS_ALERT = 6;
/** The first alert, before the panel's warning (LIMIT_WARN_RATIO, 70 %). */
export const LIMIT_NOTICE_RATIO = 0.5;

export interface BrakeSetting {
  /** Off: the monitor still alerts, but nothing is refused (the panel warns). */
  enabled: boolean;
  /** The share of a limit (whole percent, 50-95) at which the brake engages. */
  percent: number;
  /** Workers Paid only (use beyond the included amounts is billed, never refused). */
  paid: {
    /** Apply `percent` to the month's included amounts (PAID_MONTHLY_INCLUDED). */
    includedShare: boolean;
    /** Also engage when today's overage at list prices reaches this many USD; null: no cap. */
    usdPerDay: number | null;
    /**
     * Also engage when the billing cycle's overage at list prices reaches this many USD, until
     * the cycle ends; null: no cap. Cloudflare's spend caps are per cycle too.
     */
    usdPerCycle: number | null;
  };
}

export const DEFAULT_BRAKE_SETTING: BrakeSetting = {
  enabled: true,
  percent: DEFAULT_BRAKE_PERCENT,
  paid: { includedShare: true, usdPerDay: null, usdPerCycle: null },
};

/** What engaged the brake: a limit, or one of the Paid USD caps. */
export type BrakeMetric = PaidMetric | 'paidUsdPerDay' | 'paidUsdPerCycle';

export interface BrakeEngagement {
  since: number;
  /** The figure that reached the brake; null when the admin engaged it by hand. */
  metric: BrakeMetric | null;
  /** That figure's share of its limit (or of the USD cap) when it engaged. */
  share: number | null;
  /**
   * `day` releases at the next 00:00 UTC, `month` at the end of the billing cycle (Workers Paid;
   * the name is kept from when it was the calendar month).
   */
  window: 'day' | 'month';
  /** When it releases by itself. */
  until: number;
  by: 'monitor' | 'admin';
}

/** A trigger the admin released by hand: the same figure over the same window. */
export interface ReleasedTrigger {
  metric: BrakeMetric;
  window: 'day' | 'month';
}

export interface BrakeState {
  engaged: BrakeEngagement | null;
  /** Until when the triggers released by hand are not engaged again (the next 00:00 UTC). */
  releasedUntil: number | null;
  /**
   * The triggers released by hand until `releasedUntil`. Only these are held back: any other
   * figure, and the USD caps, still engage the brake. Releasing an engagement made by hand
   * holds nothing back.
   */
  released: ReleasedTrigger[];
}

export const NO_BRAKE: BrakeState = { engaged: null, releasedUntil: null, released: [] };

/** Today's figures: the daily limits, and on Workers Paid also the Paid-only ones. */
export type DayFigures = Record<LimitMetric, Figure> & Partial<Record<PaidMetric, Figure>>;
/** Each limit's share: the daily ones always, the Paid-only ones on Workers Paid. */
export type Shares = Record<LimitMetric, number | null> &
  Partial<Record<PaidMetric, number | null>>;

/** The figures the monitor stored last (the admin panel shows them without asking Cloudflare). */
export interface LimitsSnapshot {
  fetchedAt: number;
  /** The UTC day of `today`. */
  day: string;
  /** The plan the shares were taken against; null when unknown (compared as Workers Free). */
  plan: WorkersPlan | null;
  today: DayFigures;
  /**
   * The billing cycle (UTC days) and where it came from: the Workers Paid subscription
   * (`detected`), the admin's reset day (`manual`) or the calendar month (`calendar`). On Workers
   * Free it is only shown (the Realtime budget follows it); the brake uses daily limits there.
   */
  cycle?: ResolvedCycle;
  /** Workers Paid: the billing cycle so far (`start` and `end` as in `cycle`). */
  month: {
    start: string;
    /** Absent in snapshots stored before the cycle was detected (the calendar month then). */
    end?: string;
    figures: Record<LimitMetric, Figure> & Partial<Record<PaidMetric, Figure>>;
    overageUsd: number;
    /** Today's part of the overage (the brake's USD-per-day cap). */
    todayUsd: number;
  } | null;
  /**
   * The share of each limit the brake compares: today's against the daily free limits, or on
   * Paid the cycle's against the included amounts. Null when the figure is unknown.
   */
  shares: Shares;
  /**
   * The first run of the current streak of runs without a single figure, and how many runs that
   * is (0 and null when the last run had figures). The brake cannot engage by itself meanwhile.
   */
  noDataSince?: number | null;
  blindRuns?: number;
}

export interface AlertsSent {
  day: string;
  /** The levels (whole percent) already e-mailed today. */
  sent: number[];
  /** Whether the "no figures" e-mail went out today. */
  blind?: boolean;
}

export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The start of the next calendar month (UTC) after `now`. */
export function nextMonthStart(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

// --- Parsing what is stored (platform_settings value_json) ---

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function brakeSettingOf(v: Record<string, unknown>): BrakeSetting {
  const d = DEFAULT_BRAKE_SETTING;
  const percent = num(v['percent']);
  const paid = isObject(v['paid']) ? v['paid'] : {};
  const usd = num(paid['usdPerDay']);
  const cycleUsd = num(paid['usdPerCycle']);
  return {
    enabled: typeof v['enabled'] === 'boolean' ? v['enabled'] : d.enabled,
    percent:
      percent !== null && Number.isInteger(percent) && percent >= BRAKE_PERCENT_MIN
        ? Math.min(BRAKE_PERCENT_MAX, percent)
        : d.percent,
    paid: {
      includedShare:
        typeof paid['includedShare'] === 'boolean' ? paid['includedShare'] : d.paid.includedShare,
      usdPerDay: usd !== null && usd > 0 ? Math.min(PAID_USD_PER_DAY_MAX, usd) : null,
      usdPerCycle:
        cycleUsd !== null && cycleUsd > 0 ? Math.min(PAID_USD_PER_CYCLE_MAX, cycleUsd) : null,
    },
  };
}

const METRICS: readonly BrakeMetric[] = [...PAID_METRICS, 'paidUsdPerDay', 'paidUsdPerCycle'];
const isMetric = (v: unknown): v is BrakeMetric => METRICS.includes(v as BrakeMetric);
const windowOf = (v: unknown): 'day' | 'month' => (v === 'month' ? 'month' : 'day');

export function brakeStateOf(v: Record<string, unknown>): BrakeState {
  const e = isObject(v['engaged']) ? v['engaged'] : null;
  const since = num(e?.['since']);
  const until = num(e?.['until']);
  const engaged: BrakeEngagement | null =
    e && since !== null && until !== null
      ? {
          since,
          metric: isMetric(e['metric']) ? e['metric'] : null,
          share: num(e['share']),
          window: windowOf(e['window']),
          until,
          by: e['by'] === 'admin' ? 'admin' : 'monitor',
        }
      : null;
  // A state stored before releases held back only their own trigger has no list: nothing is
  // held back then (the brake may engage, the safe side).
  const released = Array.isArray(v['released'])
    ? v['released'].flatMap((r: unknown) =>
        isObject(r) && isMetric(r['metric'])
          ? [{ metric: r['metric'], window: windowOf(r['window']) }]
          : [],
      )
    : [];
  return { engaged, releasedUntil: num(v['releasedUntil']), released };
}

export function alertsSentOf(v: Record<string, unknown>): AlertsSent {
  const sent = Array.isArray(v['sent'])
    ? v['sent'].filter((n): n is number => typeof n === 'number')
    : [];
  return {
    day: typeof v['day'] === 'string' ? v['day'] : '',
    sent,
    ...(v['blind'] === true ? { blind: true } : {}),
  };
}

// --- The brake's arithmetic ---

/** Whether the brake holds at `now` (it lapses at `until` even before the monitor runs again). */
export function isEngaged(
  state: BrakeState,
  now: number,
): state is BrakeState & {
  engaged: BrakeEngagement;
} {
  return state.engaged !== null && now < state.engaged.until;
}

/** USD beyond the included amounts for one set of figures, at list prices (unknown: nothing). */
function overageOf(used: (m: PaidMetric) => number | null): number {
  let usd = 0;
  for (const m of PAID_METRICS) {
    const u = used(m);
    if (u === null) continue;
    usd += (Math.max(0, u - PAID_MONTHLY_INCLUDED[m]) / 1_000_000) * PAID_USD_PER_MILLION[m];
  }
  return usd;
}

/**
 * Workers Paid: today's part of the month's overage, the month's overage minus what it was before
 * today (the included amounts are used up first, so a day that only fills them costs nothing).
 */
export function todayOverageUsd(
  month: Record<LimitMetric, Figure> & Partial<Record<PaidMetric, Figure>>,
  today: DayFigures,
): number {
  const all = overageOf((m) => month[m]?.used ?? null);
  const before = overageOf((m) => {
    const total = month[m]?.used ?? null;
    const day = today[m]?.used ?? null;
    return total === null ? null : Math.max(0, total - (day ?? 0));
  });
  return Math.max(0, all - before);
}

/** Whether a run had no figure at all (the monitor is blind: the brake cannot engage). */
export function noFigures(today: DayFigures): boolean {
  return LIMIT_METRICS.every((m) => today[m].used === null);
}

/** The share of each limit the brake and the alerts compare (see LimitsSnapshot.shares). */
export function sharesOf(
  plan: WorkersPlan | null,
  today: DayFigures,
  month: (Record<LimitMetric, Figure> & Partial<Record<PaidMetric, Figure>>) | null,
): Shares {
  if (plan === 'paid' && month) {
    // The Paid-only figures (CPU time) count when the run read them.
    const metrics = PAID_METRICS.filter((m) => month[m] !== undefined);
    return Object.fromEntries(
      metrics.map((m) => {
        const used = month[m]?.used ?? null;
        return [m, used === null ? null : used / PAID_MONTHLY_INCLUDED[m]];
      }),
    ) as Shares;
  }
  return Object.fromEntries(
    LIMIT_METRICS.map((m) => {
      const used = today[m].used;
      return [m, used === null ? null : used / FREE_TIER_DAILY[m]];
    }),
  ) as Shares;
}

/** Every known share, the largest first. */
function sharesByRank(shares: Shares): { metric: PaidMetric; share: number }[] {
  return PAID_METRICS.flatMap((m) => {
    const share = shares[m];
    return share === null || share === undefined ? [] : [{ metric: m, share }];
  }).sort((a, b) => b.share - a.share);
}

/** The limit closest to its end, or null when no figure is known. */
export function worstShare(shares: Shares): { metric: PaidMetric; share: number } | null {
  return sharesByRank(shares)[0] ?? null;
}

/** When a cycle engagement releases: the end of the snapshot's cycle, else the next month. */
function cycleEnd(snapshot: LimitsSnapshot, now: number): number {
  const end = snapshot.month?.end ?? snapshot.cycle?.end;
  const at = end === undefined ? NaN : Date.parse(`${end}T00:00:00Z`);
  return Number.isFinite(at) && at > now ? at : nextMonthStart(now);
}

export type BrakeTrigger = Omit<BrakeEngagement, 'since' | 'by'>;

/**
 * Every trigger the snapshot reaches, in order. Workers Free (or an unknown plan, the safe side):
 * each limit's share today at the admin's percent, until the next 00:00 UTC. Workers Paid: each
 * limit's share of the cycle's included amounts (until the cycle ends), the cycle's overage at
 * the per-cycle USD cap (until the cycle ends) and today's overage at the per-day cap (until the
 * next 00:00 UTC), whichever the admin chose.
 */
export function brakeTriggers(
  snapshot: LimitsSnapshot,
  setting: BrakeSetting,
  now: number,
): BrakeTrigger[] {
  if (!setting.enabled) return [];
  const ratio = setting.percent / 100;
  const reached = sharesByRank(snapshot.shares).filter((s) => s.share >= ratio);
  const month = snapshot.plan === 'paid' ? snapshot.month : null;
  if (!month) {
    return reached.map((s) => ({ ...s, window: 'day', until: nextUtcMidnight(now) }));
  }
  const triggers: BrakeTrigger[] = setting.paid.includedShare
    ? reached.map((s) => ({ ...s, window: 'month', until: cycleEnd(snapshot, now) }))
    : [];
  const cycleCap = setting.paid.usdPerCycle;
  if (cycleCap !== null && month.overageUsd >= cycleCap) {
    triggers.push({
      metric: 'paidUsdPerCycle',
      share: month.overageUsd / cycleCap,
      window: 'month',
      until: cycleEnd(snapshot, now),
    });
  }
  const dayCap = setting.paid.usdPerDay;
  if (dayCap !== null && month.todayUsd >= dayCap) {
    triggers.push({
      metric: 'paidUsdPerDay',
      share: month.todayUsd / dayCap,
      window: 'day',
      until: nextUtcMidnight(now),
    });
  }
  return triggers;
}

/** Whether the admin released this trigger by hand and the release still holds. */
export function isReleased(state: BrakeState, trigger: BrakeTrigger, now: number): boolean {
  return (
    state.releasedUntil !== null &&
    now < state.releasedUntil &&
    state.released.some((r) => r.metric === trigger.metric && r.window === trigger.window)
  );
}

/**
 * What the snapshot asks of the brake, or null: the first trigger it reaches (brakeTriggers) that
 * the admin did not release today (`state`).
 */
export function brakeTrigger(
  snapshot: LimitsSnapshot,
  setting: BrakeSetting,
  now: number,
  state: BrakeState = NO_BRAKE,
): BrakeTrigger | null {
  return brakeTriggers(snapshot, setting, now).find((t) => !isReleased(state, t, now)) ?? null;
}

/**
 * The brake after a monitor run: an engagement that reached its `until` lapses, a new trigger
 * engages it unless the admin released that trigger today, and an engagement that is still on
 * stays (a longer trigger only moves its release later). `engagedNow` says the run engaged it.
 */
export function nextBrakeState(
  state: BrakeState,
  trigger: BrakeTrigger | null,
  now: number,
): { state: BrakeState; engagedNow: boolean } {
  const holds = state.releasedUntil !== null && now < state.releasedUntil;
  const releasedUntil = holds ? state.releasedUntil : null;
  const released = holds ? state.released : [];
  const engaged = isEngaged(state, now) ? state.engaged : null;
  if (engaged) {
    const later =
      trigger && trigger.until > engaged.until
        ? { until: trigger.until, window: trigger.window }
        : {};
    return {
      state: { engaged: { ...engaged, ...later }, releasedUntil, released },
      engagedNow: false,
    };
  }
  if (trigger && !isReleased(state, trigger, now)) {
    return {
      state: { engaged: { ...trigger, since: now, by: 'monitor' }, releasedUntil, released },
      engagedNow: true,
    };
  }
  return { state: { engaged: null, releasedUntil, released }, engagedNow: false };
}

/**
 * The admin releases the brake: the trigger that engaged it (its figure and window) is held back
 * until the next 00:00 UTC, with any released earlier today; every other trigger, the USD caps
 * included, still engages it. Releasing an engagement made by hand (or nothing) holds nothing
 * back.
 */
export function releasedState(now: number, before: BrakeState = NO_BRAKE): BrakeState {
  const until = nextUtcMidnight(now);
  const earlier =
    before.releasedUntil !== null && now < before.releasedUntil ? before.released : [];
  const engaged = isEngaged(before, now) ? before.engaged : null;
  const mine: ReleasedTrigger[] =
    engaged?.metric != null ? [{ metric: engaged.metric, window: engaged.window }] : [];
  const released = [...earlier, ...mine].filter(
    (r, i, all) => all.findIndex((o) => o.metric === r.metric && o.window === r.window) === i,
  );
  return { engaged: null, releasedUntil: until, released };
}

/** The admin engages the brake by hand: until the next 00:00 UTC, or a release. */
export function engagedByHand(now: number): BrakeState {
  return {
    engaged: {
      since: now,
      metric: null,
      share: null,
      window: 'day',
      until: nextUtcMidnight(now),
      by: 'admin',
    },
    releasedUntil: null,
    released: [],
  };
}

/** The levels (whole percent) e-mailed once a day: 50 %, 70 % and the brake's (90 % when off). */
export function alertLevels(setting: BrakeSetting): number[] {
  const brake = setting.enabled ? setting.percent : 90;
  const levels = [LIMIT_NOTICE_RATIO * 100, LIMIT_WARN_RATIO * 100, brake].map(Math.round);
  return [...new Set(levels)].sort((a, b) => a - b);
}

/**
 * The level to e-mail now, or null: the highest level the worst share reached that was not sent
 * today. Lower levels reached at the same time are marked sent with it (one e-mail, not three).
 */
export function alertToSend(
  share: number | null,
  levels: readonly number[],
  sent: AlertsSent,
  day: string,
): { level: number; sent: AlertsSent } | null {
  if (share === null) return null;
  const already = sent.day === day ? sent.sent : [];
  const reached = levels.filter((l) => share * 100 >= l);
  const top = reached[reached.length - 1];
  if (top === undefined || already.includes(top)) return null;
  return { level: top, sent: { day, sent: [...new Set([...already, ...reached])].sort() } };
}

/** Seconds until the brake releases by itself, for Retry-After. */
export function retryAfterSeconds(engaged: BrakeEngagement, now: number): number {
  return Math.max(1, Math.ceil((engaged.until - now) / 1000));
}

// --- D1 ---

/** The stored values the monitor reads, in one query (seven rows read at most). */
export async function readBrakeRows(db: D1Database): Promise<{
  setting: BrakeSetting;
  state: BrakeState;
  alerts: AlertsSent;
  snapshot: LimitsSnapshot | null;
  workersPlan: unknown;
  /** The cycle last detected from the account's subscription (BILLING_CYCLE_KEY), or null. */
  storedCycle: BillingCycle | null;
  /** The admin's billing cycle reset day (the Realtime budget's), or null when never saved. */
  manualCycleDay: number | null;
}> {
  const { results } = await db
    .prepare(
      `SELECT key, value_json FROM platform_settings
       WHERE key IN (?, ?, ?, ?, 'workers_plan', ?, ?)`,
    )
    .bind(
      BRAKE_SETTING_KEY,
      BRAKE_STATE_KEY,
      ALERTS_KEY,
      SNAPSHOT_KEY,
      BILLING_CYCLE_KEY,
      BUDGET_KEY,
    )
    .all<{ key: string; value_json: string }>();
  const byKey = new Map(results.map((r) => [r.key, parse(r.value_json)]));
  const snapshot = byKey.get(SNAPSHOT_KEY);
  const day = byKey.get(BUDGET_KEY)?.['cycleResetDay'];
  return {
    setting: brakeSettingOf(byKey.get(BRAKE_SETTING_KEY) ?? {}),
    state: brakeStateOf(byKey.get(BRAKE_STATE_KEY) ?? {}),
    alerts: alertsSentOf(byKey.get(ALERTS_KEY) ?? {}),
    snapshot:
      snapshot && typeof snapshot['fetchedAt'] === 'number'
        ? (snapshot as unknown as LimitsSnapshot)
        : null,
    workersPlan: byKey.get('workers_plan')?.['plan'],
    storedCycle: cycleOf(byKey.get(BILLING_CYCLE_KEY)),
    manualCycleDay:
      typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 31 ? day : null,
  };
}

function parse(json: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(json);
    return isObject(v) ? v : {};
  } catch {
    return {};
  }
}

/** An upsert of one platform_settings key (one row written; updated_by null for the monitor). */
export function putSetting(
  db: D1Database,
  key: string,
  value: unknown,
  actorId: string | null,
  now: number,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO platform_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(key, JSON.stringify(value), actorId, now);
}

// --- The cached flag the Worker and the objects check ---

/** How long an isolate trusts its copy of the brake's state (a D1 read at most this often). */
export const BRAKE_CACHE_MS = 30_000;

let cache: { at: number; state: BrakeState } | null = null;
/**
 * The read in flight, shared: every caller that finds the copy stale while it loads awaits this
 * one promise, so there is one D1 read, not one per caller, and their continuations run in the
 * order they arrived (frames of a socket are not handled out of order across the read).
 */
let loading: Promise<BrakeState> | null = null;

/**
 * The brake's state as this isolate last read it, refreshed from D1 at most every
 * BRAKE_CACHE_MS: no D1 read and no Durable Object request per request. A failed read keeps the
 * last state (or none): the brake never stops the app because D1 did not answer.
 */
export async function cachedBrakeState(
  db: D1Database,
  now: number = Date.now(),
  maxAgeMs: number = BRAKE_CACHE_MS,
): Promise<BrakeState> {
  if (cache && now - cache.at < maxAgeMs && now >= cache.at) return cache.state;
  if (loading) return loading;
  const read: Promise<BrakeState> = loadBrakeState(db, now).finally(() => {
    if (loading === read) loading = null;
  });
  loading = read;
  return read;
}

async function loadBrakeState(db: D1Database, now: number): Promise<BrakeState> {
  try {
    const row = await db
      .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
      .bind(BRAKE_STATE_KEY)
      .first<{ value_json: string }>();
    cache = { at: now, state: row ? brakeStateOf(parse(row.value_json)) : NO_BRAKE };
  } catch (error) {
    console.warn('limits brake: state read failed', error);
    cache = { at: now, state: cache?.state ?? NO_BRAKE };
  }
  return cache.state;
}

/** After this isolate changed the state (or in tests): the next check reads D1 again. */
export function forgetBrakeState(state?: BrakeState, now: number = Date.now()): void {
  cache = state ? { at: now, state } : null;
  loading = null;
}
