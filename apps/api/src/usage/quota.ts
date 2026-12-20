// SPDX-License-Identifier: AGPL-3.0-only
// The instance's quota right now (PLANO 15, brakes 1–4; ADR 0037): the billing cycle, the month's
// estimate from usage_daily, the real usage from usage_real_daily, the brake state from
// quotaState() against the admin's monthly limit, and the projection to the cycle's end. The
// cycle is the one the limits monitor detected from the account's Workers Paid subscription, else
// the admin's reset day, else the calendar month (docs/adr/0054).
// The admin overview shows all of it; /api/me exposes only the codes and the limit.

import {
  type BrakeSettings,
  type Budget,
  budgetLimitGB,
  type CycleProjection,
  DEFAULT_BRAKE_SETTINGS,
  projectCycle,
  quotaState,
  type QuotaState,
  cycleOf,
  resolveCycle,
  type ResolvedCycle,
} from '@openlive/usage';
import { type PlatformSettings, platformSettings } from '../db/platform';
import { BILLING_CYCLE_KEY } from './limits-brake';
import { type MonthTotal, monthTotal, realMonthTotal } from './meter';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface InstanceQuota {
  /** The billing cycle, and where it came from (detected, the admin's day, the calendar month). */
  cycle: ResolvedCycle;
  /** Whole UTC days until the cycle turns over, today included. */
  daysLeft: number;
  budget: Budget;
  brakes: BrakeSettings;
  estimate: MonthTotal;
  /** Real egress (GB) reported by Cloudflare, or null when nothing was fetched this cycle. */
  realGB: number | null;
  state: QuotaState;
  projection: CycleProjection;
}

export async function instanceQuota(
  db: D1Database,
  now: Date,
  settings?: PlatformSettings,
): Promise<InstanceQuota> {
  const [s, detected] = await Promise.all([settings ?? platformSettings(db), detectedCycle(db)]);
  // On Workers Free nothing is stored, so this is the admin's day as it always was.
  const cycle = resolveCycle(now, detected, s.cycleResetDay);
  const brakes: BrakeSettings = {
    ...DEFAULT_BRAKE_SETTINGS,
    quotaGB: budgetLimitGB(s.budget),
    mode: s.quotaMode,
    autoEconomy: s.autoEconomy,
  };
  const [estimate, realGB] = await Promise.all([monthTotal(db, cycle), realMonthTotal(db, cycle)]);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const state = quotaState({ estimatedGB: estimate.egressGB, realGB }, brakes);
  return {
    cycle,
    daysLeft: Math.round((Date.parse(`${cycle.end}T00:00:00Z`) - today) / DAY_MS),
    budget: s.budget,
    brakes,
    estimate,
    realGB,
    state,
    projection: projectCycle(state.usedGB, now, cycle, brakes),
  };
}

/**
 * The billing cycle the limits monitor last detected from the account's Workers Paid subscription
 * (usage/limits-monitor.ts), or null (Workers Free, no Billing Read, never run). A failed read
 * counts as none: the admin's day then applies.
 */
async function detectedCycle(db: D1Database) {
  try {
    const row = await db
      .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
      .bind(BILLING_CYCLE_KEY)
      .first<{ value_json: string }>();
    return row ? cycleOf(JSON.parse(row.value_json)) : null;
  } catch {
    return null;
  }
}
