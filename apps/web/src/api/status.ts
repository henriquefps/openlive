// SPDX-License-Identifier: AGPL-3.0-only
import {
  getSpaceStatus,
  type SpaceStatus,
  STATUS_RANGES,
  type StatusRange,
  type StatusSummary,
  type StatusUnavailable,
  type TtffStats,
} from '@openlive/client';
import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiSend, webApi } from './client.ts';
import { queryClient } from './query-client.ts';

export { STATUS_RANGES };
export type { SpaceStatus, StatusRange, StatusSummary, StatusUnavailable, TtffStats };

// The space status page and the admin's view of every space (PLANO 16): the last 24 hours or 7
// days of playback and helper metrics, read by the Worker from Analytics Engine
// (apps/api/src/metrics/status.ts).

export interface SpaceStatusRow {
  spaceId: string;
  /** Null for a deleted space (its metrics stay three months). */
  name: string | null;
  slug: string | null;
  summary?: StatusSummary;
}

export type AdminStatus = { range: StatusRange } & (
  { available: true; summary: StatusSummary; spaces: SpaceStatusRow[] } | StatusUnavailable
);

export const spaceStatusQuery = (spaceId: string, range: StatusRange) =>
  queryOptions({
    queryKey: ['space', spaceId, 'status', range],
    queryFn: () => getSpaceStatus(webApi, spaceId, range),
    refetchInterval: 60_000,
  });

export const adminStatusQuery = (range: StatusRange) =>
  queryOptions({
    queryKey: ['admin', 'status', range],
    queryFn: () => apiGet<AdminStatus>(`/api/admin/status?range=${range}`),
    refetchInterval: 60_000,
  });

// The Cloudflare limits panel (docs/adr/0044, apps/api/src/usage/cloudflare-limits.ts).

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
/** Workers Paid only (no daily Free limit): the Worker's CPU time in ms (docs/adr/0054). */
export type PaidOnlyMetric = 'workerCpuMs';
/** Where the billing cycle came from (docs/adr/0054). */
export type CycleSource = 'detected' | 'manual' | 'calendar';
/** Warning and critical shares of a limit (same as the API). */
export const LIMIT_WARN_RATIO = 0.7;
export const LIMIT_CRITICAL_RATIO = 0.9;

export const WORKERS_PLANS = ['detect', 'free', 'paid'] as const;
export type WorkersPlanSetting = (typeof WORKERS_PLANS)[number];

/** Why a figure is not known; `detail` is what Cloudflare said (an error message, a status). */
export type LimitUnavailable = (
  | { reason: 'not_configured'; missing: string[] }
  | { reason: 'permission'; permission: string }
  | { reason: 'not_exposed' }
  | { reason: 'failed' }
) & { detail?: string };

/**
 * Null when Cloudflare does not give the figure, with the reason. `empty`: Cloudflare reported no
 * rows for the window (nothing yet, or its analytics lagging), so the 0 says so.
 */
export type LimitFigure = { used: number; empty?: true } | ({ used: null } & LimitUnavailable);

/** One GraphQL query of the panel and Cloudflare's raw answer (the "raw responses" disclosure). */
export interface LimitQueryTrace {
  metric: LimitMetric | PaidOnlyMetric;
  window: 'today' | 'last24h' | 'month';
  query: string;
  variables: { since: string; until?: string };
  status: number | null;
  response: string;
}

export interface LimitsReport {
  plan: {
    setting: WorkersPlanSetting;
    detected: 'free' | 'paid' | null;
    detection: LimitUnavailable | null;
    effective: 'free' | 'paid' | null;
    /** The Workers Paid subscription's current billing period, when it could be read. */
    detectedCycle?: { start: string; end: string } | null;
  };
  fetchedAt: number;
  resetsAt: number;
  today: Record<LimitMetric, LimitFigure>;
  /** The 24 hours before `fetchedAt` (D1 by whole hours). */
  last24h: Record<LimitMetric, LimitFigure>;
  /** On Workers Paid: the billing cycle so far (`start`..`end`, from `source`). */
  month: {
    start: string;
    end?: string;
    source?: CycleSource;
    figures: Record<LimitMetric, LimitFigure> & Partial<Record<PaidOnlyMetric, LimitFigure>>;
    overageUsd: number;
  } | null;
  limits: {
    freeDaily: Record<LimitMetric, number>;
    /** Per billing cycle; Workers CPU time (ms) is a Paid-only line. */
    paidMonthly: Record<LimitMetric, number> & Partial<Record<PaidOnlyMetric, number>>;
    paidUsdPerMillion: Record<LimitMetric, number> & Partial<Record<PaidOnlyMetric, number>>;
  };
  /** Workers Logs events, estimated from the invocations and the sampling (docs/adr/0047). */
  logs: {
    sampling: number;
    today: LimitFigure;
    last24h: LimitFigure;
    month: LimitFigure | null;
    freeDaily: number;
    paidMonthly: number;
    paidUsdPerMillion: number;
    /** Since 2026-12-01 Cloudflare bills logs by volume: the limits above are these, in events. */
    bytesPerEvent?: number;
    freeDailyGb?: number;
    paidIncludedGb?: number;
    paidUsdPerGb?: number;
  };
  debug: LimitQueryTrace[];
}

export const limitsQuery = queryOptions({
  queryKey: ['admin', 'limits'],
  queryFn: () => apiGet<LimitsReport>('/api/admin/limits'),
  refetchInterval: 5 * 60_000,
});

export async function setWorkersPlan(plan: WorkersPlanSetting): Promise<void> {
  await apiSend('PUT', '/api/admin/workers-plan', { plan });
  await queryClient.invalidateQueries({ queryKey: limitsQuery.queryKey });
}

// The limits monitor and brake (docs/adr/0054, apps/api/src/usage/limits-brake.ts).

export interface BrakeSetting {
  enabled: boolean;
  /** Whole percent, 50-95. */
  percent: number;
  paid: {
    includedShare: boolean;
    usdPerDay: number | null;
    /** USD of overage per billing cycle; null: no cap. Left out of a PUT, the stored one stays. */
    usdPerCycle?: number | null;
  };
}

export type BrakeMetric = LimitMetric | PaidOnlyMetric | 'paidUsdPerDay' | 'paidUsdPerCycle';

export interface BrakeEngagement {
  since: number;
  metric: BrakeMetric | null;
  share: number | null;
  window: 'day' | 'month';
  until: number;
  by: 'monitor' | 'admin';
}

/** The figures the monitor stored last (no Cloudflare query when the panel opens). */
export interface LimitsSnapshot {
  fetchedAt: number;
  day: string;
  plan: 'free' | 'paid' | null;
  today: Record<LimitMetric, LimitFigure> & Partial<Record<PaidOnlyMetric, LimitFigure>>;
  /** The billing cycle and where it came from (on Free only shown; the brake uses the day). */
  cycle?: { start: string; end: string; source: CycleSource };
  month: {
    start: string;
    end?: string;
    figures: Record<LimitMetric, LimitFigure> & Partial<Record<PaidOnlyMetric, LimitFigure>>;
    overageUsd: number;
    todayUsd: number;
  } | null;
  shares: Record<LimitMetric, number | null> & Partial<Record<PaidOnlyMetric, number | null>>;
  /** The first of the current runs without any figure (null when the last run had figures). */
  noDataSince?: number | null;
  /** How many runs in a row had no figure (the admins are e-mailed at 6, once a day). */
  blindRuns?: number;
}

export interface BrakeView {
  setting: BrakeSetting;
  state: {
    engaged: BrakeEngagement | null;
    releasedUntil: number | null;
    /** What a release by hand holds back until releasedUntil (only these triggers). */
    released?: { metric: BrakeMetric; window: 'day' | 'month' }[];
  };
  snapshot: LimitsSnapshot | null;
  alertLevels: number[];
  alertsSentToday: number[];
  bounds: { percentMin: number; percentMax: number; usdPerDayMax: number; usdPerCycleMax?: number };
  now: number;
}

export const brakeQuery = queryOptions({
  queryKey: ['admin', 'limits', 'brake'],
  queryFn: () => apiGet<BrakeView>('/api/admin/limits/brake'),
  // The monitor runs every 5 minutes; the state can change by hand in between.
  refetchInterval: 60_000,
});

async function afterBrake(view: BrakeView): Promise<BrakeView> {
  queryClient.setQueryData(brakeQuery.queryKey, view);
  return view;
}

export async function saveBrakeSetting(setting: BrakeSetting): Promise<BrakeView> {
  return afterBrake(await apiSend<BrakeView>('PUT', '/api/admin/limits/brake', setting));
}

export async function releaseBrake(): Promise<BrakeView> {
  return afterBrake(await apiSend<BrakeView>('POST', '/api/admin/limits/brake/release', {}));
}

export async function engageBrake(): Promise<BrakeView> {
  return afterBrake(await apiSend<BrakeView>('POST', '/api/admin/limits/brake/engage', {}));
}
