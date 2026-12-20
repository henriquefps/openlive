// SPDX-License-Identifier: AGPL-3.0-only
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setEmailSenderForTests } from '../src/auth/email';
import type { RoomDO } from '../src/do/room';
import { DEV_USER_HEADER } from '../src/room/identity';
import { METRIC_SOURCES, overageUsd, resetLimitsCache } from '../src/usage/cloudflare-limits';
import {
  FREE_TIER_DAILY,
  LIMIT_METRICS,
  type LimitMetric,
  PAID_METRICS,
  PAID_MONTHLY_INCLUDED,
  type PaidMetric,
} from '../src/usage/free-tier';
import {
  alertLevels,
  alertToSend,
  BILLING_CYCLE_KEY,
  BLIND_RUNS_ALERT,
  BRAKE_SETTING_KEY,
  BRAKE_STATE_KEY,
  type BrakeSetting,
  brakeTrigger,
  DEFAULT_BRAKE_SETTING,
  engagedByHand,
  cachedBrakeState,
  forgetBrakeState,
  type LimitsSnapshot,
  nextBrakeState,
  nextMonthStart,
  NO_BRAKE,
  readBrakeRows,
  releasedState,
  sharesOf,
  todayOverageUsd,
} from '../src/usage/limits-brake';
import { runLimitsMonitor } from '../src/usage/limits-monitor';
import { instanceQuota } from '../src/usage/quota';
import { GRAPHQL_ENDPOINT } from '../src/usage/realtime-usage';
import { onQuarterHour } from '../src/usage/scheduled';
import { FakeSender } from './auth-helpers';
import { Client, newRoom, roomStub, seed, SPACE_ID, upgrade, USERS } from './room-helpers';

// The limits monitor and brake (docs/adr/0054) against a fake Cloudflare API: never a real account.

const NOW = Date.UTC(2026, 10, 7, 12, 0);
const MIDNIGHT = Date.UTC(2026, 10, 8);

beforeAll(async () => {
  await seed();
  // A platform admin with an address, for the alert e-mails.
  await env.DB.prepare(
    `UPDATE users SET is_platform_admin = 1, primary_email = 'admin@example.com', locale = 'en'
     WHERE id = ?`,
  )
    .bind(USERS.owner.id)
    .run();
});

let sender: FakeSender;
beforeEach(async () => {
  resetLimitsCache();
  sender = new FakeSender();
  setEmailSenderForTests(sender);
  await env.DB.prepare(
    `DELETE FROM platform_settings
     WHERE key LIKE 'limits_%' OR key IN ('workers_plan', 'billing_cycle', 'budget')`,
  ).run();
  forgetBrakeState();
});
afterEach(() => {
  vi.restoreAllMocks();
  setEmailSenderForTests(null);
  forgetBrakeState();
});

type Sums = Partial<Record<PaidMetric, number>>;

/** The account's subscriptions as Cloudflare lists them (Workers Paid with its period). */
const WORKERS_PAID = {
  state: 'Paid',
  frequency: 'monthly',
  current_period_start: '2026-10-11T00:00:00Z',
  current_period_end: '2026-11-11T00:00:00Z',
  rate_plan: { id: 'workers_paid', public_name: 'Workers Paid' },
};

/**
 * Cloudflare's GraphQL API answering `today` and the cycle's sums per metric (date_geq: $since),
 * and the subscriptions (by default 403: no Billing Read). The cycle's query starts on the 1st or
 * on `cycleStart`; the tests' days are neither.
 */
function fakeAnalytics(
  today: Sums,
  month: Sums = today,
  opts: { subscriptions?: object[] | number; cycleStart?: string; failing?: boolean } = {},
) {
  const queries: string[] = [];
  const sinces: string[] = [];
  const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).endsWith('/subscriptions')) {
      const subs = opts.subscriptions ?? 403;
      return typeof subs === 'number'
        ? Response.json({ success: false, errors: [{ message: 'no' }] }, { status: subs })
        : Response.json({ success: true, result: subs });
    }
    expect(String(url)).toBe(GRAPHQL_ENDPOINT);
    const { query, variables } = JSON.parse(String(init?.body)) as {
      query: string;
      variables: { since: string };
    };
    queries.push(query);
    sinces.push(variables.since);
    if (opts.failing) {
      return Response.json({ data: null, errors: [{ message: 'Unauthorized' }] }, { status: 403 });
    }
    const metric = PAID_METRICS.find((m) => {
      const s = METRIC_SOURCES[m];
      return query.includes(`${s.dataset}(`) && query.includes(`sum { ${s.field} }`);
    });
    if (!metric) throw new Error('unexpected query');
    const cycle = variables.since.endsWith('-01') || variables.since === opts.cycleStart;
    const source: { field: string; scale?: number } = METRIC_SOURCES[metric];
    // The CPU time comes in microseconds.
    const value = ((cycle ? month : today)[metric] ?? 0) / (source.scale ?? 1);
    return Response.json({
      data: { viewer: { accounts: [{ groups: [{ sum: { [source.field]: value } }] }] } },
      errors: null,
    });
  }) as unknown as typeof fetch;
  return { fetchFn, queries, sinces };
}

async function putJson(key: string, value: unknown) {
  await env.DB.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, 0)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
  )
    .bind(key, JSON.stringify(value))
    .run();
}

async function setBrake(setting: BrakeSetting) {
  await putJson(BRAKE_SETTING_KEY, setting);
}

const configured = {
  ...env,
  CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: 'acc',
  APP_ORIGIN: 'https://openlive.example',
};

async function setPlan(plan: 'free' | 'paid') {
  await env.DB.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_at) VALUES ('workers_plan', ?, 0)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
  )
    .bind(JSON.stringify({ plan }))
    .run();
}

const share = (m: LimitMetric, s: number): Sums => ({ [m]: Math.round(FREE_TIER_DAILY[m] * s) });

function snapshotOf(
  today: Sums,
  month: Sums | null,
  plan: 'free' | 'paid' | null,
  cycle?: { start: string; end: string },
): LimitsSnapshot {
  const figures = (sums: Sums, metrics: readonly PaidMetric[]) =>
    Object.fromEntries(metrics.map((m) => [m, { used: sums[m] ?? 0 }])) as Record<
      PaidMetric,
      { used: number }
    >;
  const t = figures(today, plan === 'paid' ? PAID_METRICS : LIMIT_METRICS);
  const mo = month ? figures(month, PAID_METRICS) : null;
  return {
    fetchedAt: NOW,
    day: '2026-11-07',
    plan,
    today: t,
    month: mo
      ? {
          start: cycle?.start ?? '2026-11-01',
          ...(cycle ? { end: cycle.end } : {}),
          figures: mo,
          overageUsd: overageUsd(mo),
          todayUsd: todayOverageUsd(mo, t),
        }
      : null,
    shares: sharesOf(plan, t, mo),
  };
}

describe('the brake arithmetic', () => {
  it('engages on Free at the percent for any metric, until 00:00 UTC', () => {
    for (const m of LIMIT_METRICS) {
      expect(
        brakeTrigger(snapshotOf(share(m, 0.79), null, 'free'), DEFAULT_BRAKE_SETTING, NOW),
      ).toBeNull();
      expect(
        brakeTrigger(snapshotOf(share(m, 0.8), null, 'free'), DEFAULT_BRAKE_SETTING, NOW),
      ).toEqual({ metric: m, share: 0.8, window: 'day', until: MIDNIGHT });
    }
    // An unknown plan is compared as Free, the safe side.
    expect(
      brakeTrigger(snapshotOf(share('doRequests', 0.9), null, null), DEFAULT_BRAKE_SETTING, NOW)
        ?.metric,
    ).toBe('doRequests');
    // Off: never.
    expect(
      brakeTrigger(
        snapshotOf(share('doRequests', 1.2), null, 'free'),
        { ...DEFAULT_BRAKE_SETTING, enabled: false },
        NOW,
      ),
    ).toBeNull();
  });

  it('on Paid uses the month against the included amounts, or the USD a day', () => {
    const monthShare = { doRowsWritten: PAID_MONTHLY_INCLUDED.doRowsWritten * 0.85 };
    const paid = snapshotOf({ doRowsWritten: 5_000_000 }, monthShare, 'paid');
    expect(brakeTrigger(paid, DEFAULT_BRAKE_SETTING, NOW)).toEqual({
      metric: 'doRowsWritten',
      share: 0.85,
      window: 'month',
      until: nextMonthStart(NOW),
    });
    expect(nextMonthStart(NOW)).toBe(Date.UTC(2026, 11, 1));
    // Today's 5 million rows on top of a month already 10 million past the included 50 million:
    // all 5 million are beyond it, $1.00 a million.
    const over = snapshotOf({ doRowsWritten: 5_000_000 }, { doRowsWritten: 60_000_000 }, 'paid');
    expect(over.month?.todayUsd).toBeCloseTo(5);
    // Only the part of today beyond the included amount counts: 52 M - 5 M today = 47 M before.
    const partly = snapshotOf({ doRowsWritten: 5_000_000 }, { doRowsWritten: 52_000_000 }, 'paid');
    expect(partly.month?.todayUsd).toBeCloseTo(2);
    const capped = {
      ...DEFAULT_BRAKE_SETTING,
      paid: { includedShare: false, usdPerDay: 4, usdPerCycle: null },
    };
    expect(brakeTrigger(over, capped, NOW)).toEqual({
      metric: 'paidUsdPerDay',
      share: 1.25,
      window: 'day',
      until: MIDNIGHT,
    });
    expect(brakeTrigger(partly, capped, NOW)).toBeNull();
    // Below the included share and no cap: nothing.
    const below = snapshotOf({ doRowsWritten: 5_000_000 }, { doRowsWritten: 30_000_000 }, 'paid');
    expect(below.month?.todayUsd).toBe(0);
    expect(brakeTrigger(below, DEFAULT_BRAKE_SETTING, NOW)).toBeNull();
  });

  it('lapses at its release time, and a release by hand holds back only its trigger', () => {
    const trigger = {
      metric: 'doRequests' as const,
      share: 0.8,
      window: 'day' as const,
      until: MIDNIGHT,
    };
    const on = nextBrakeState(NO_BRAKE, trigger, NOW);
    expect(on.engagedNow).toBe(true);
    expect(on.state.engaged).toMatchObject({ since: NOW, by: 'monitor', until: MIDNIGHT });
    // Still above the next run: engaged, not again.
    expect(nextBrakeState(on.state, trigger, NOW + 300_000)).toEqual({
      state: on.state,
      engagedNow: false,
    });
    // Past 00:00 UTC with the new day's low figures: released.
    expect(nextBrakeState(on.state, null, MIDNIGHT).state).toEqual(NO_BRAKE);
    // Released by hand: that figure over that window is held back until 00:00 UTC...
    const released = releasedState(NOW, on.state);
    expect(released).toEqual({
      engaged: null,
      releasedUntil: MIDNIGHT,
      released: [{ metric: 'doRequests', window: 'day' }],
    });
    expect(nextBrakeState(released, trigger, NOW + 300_000).engagedNow).toBe(false);
    // ...and only it: another figure, or a USD cap, still engages the brake.
    const other = { ...trigger, metric: 'd1RowsRead' as const };
    const again = nextBrakeState(released, other, NOW + 300_000);
    expect(again.engagedNow).toBe(true);
    expect(again.state.released).toEqual(released.released);
    const usd = {
      metric: 'paidUsdPerDay' as const,
      share: 1,
      window: 'day' as const,
      until: MIDNIGHT,
    };
    expect(nextBrakeState(released, usd, NOW + 300_000).engagedNow).toBe(true);
    // The same figure over the cycle is another trigger.
    expect(
      nextBrakeState(released, { ...trigger, window: 'month', until: MIDNIGHT * 2 }, NOW)
        .engagedNow,
    ).toBe(true);
    // A second release the same day adds to the first.
    expect(releasedState(NOW + 600_000, again.state).released).toEqual([
      { metric: 'doRequests', window: 'day' },
      { metric: 'd1RowsRead', window: 'day' },
    ]);
    // From 00:00 UTC nothing is held back.
    expect(nextBrakeState(released, trigger, MIDNIGHT).engagedNow).toBe(true);
    // Releasing an engagement made by hand holds nothing back.
    expect(releasedState(NOW, engagedByHand(NOW)).released).toEqual([]);
    expect(engagedByHand(NOW).engaged).toMatchObject({
      by: 'admin',
      until: MIDNIGHT,
      metric: null,
    });
  });

  it('brakeTrigger skips a released trigger for the next one the snapshot reaches', () => {
    const snapshot = snapshotOf(
      { ...share('doRequests', 0.9), ...share('d1RowsRead', 0.85) },
      null,
      'free',
    );
    const state = releasedState(
      NOW,
      nextBrakeState(NO_BRAKE, brakeTrigger(snapshot, DEFAULT_BRAKE_SETTING, NOW), NOW).state,
    );
    expect(brakeTrigger(snapshot, DEFAULT_BRAKE_SETTING, NOW, state)).toMatchObject({
      metric: 'd1RowsRead',
      window: 'day',
    });
  });

  it('on Paid the cycle engagement ends with the billing cycle, and the cycle has a USD cap', () => {
    const cycle = { start: '2026-10-11', end: '2026-11-11' };
    const end = Date.UTC(2026, 10, 11);
    const included = { doRowsWritten: PAID_MONTHLY_INCLUDED.doRowsWritten * 0.85 };
    expect(
      brakeTrigger(snapshotOf({}, included, 'paid', cycle), DEFAULT_BRAKE_SETTING, NOW),
    ).toMatchObject({ metric: 'doRowsWritten', window: 'month', until: end });
    // 2 million rows written past the included 50 million: $2.00 this cycle.
    const over = snapshotOf({}, { doRowsWritten: 52_000_000 }, 'paid', cycle);
    expect(over.month?.overageUsd).toBeCloseTo(2);
    const cycleCap = {
      ...DEFAULT_BRAKE_SETTING,
      paid: { includedShare: false, usdPerDay: null, usdPerCycle: 1.5 },
    };
    expect(brakeTrigger(over, cycleCap, NOW)).toEqual({
      metric: 'paidUsdPerCycle',
      share: 2 / 1.5,
      window: 'month',
      until: end,
    });
    expect(
      brakeTrigger(over, { ...cycleCap, paid: { ...cycleCap.paid, usdPerCycle: 3 } }, NOW),
    ).toBeNull();
    // The Worker's CPU time counts on Paid: 30 million ms included, $0.02 a million beyond.
    const cpu = snapshotOf({}, { workerCpuMs: 27_000_000 }, 'paid', cycle);
    expect(cpu.shares.workerCpuMs).toBeCloseTo(0.9);
    expect(brakeTrigger(cpu, DEFAULT_BRAKE_SETTING, NOW)?.metric).toBe('workerCpuMs');
    expect(snapshotOf({}, { workerCpuMs: 130_000_000 }, 'paid').month?.overageUsd).toBeCloseTo(2);
    // Never on Free: there is no daily CPU limit.
    expect(snapshotOf({ workerCpuMs: 1e12 }, null, 'free').shares.workerCpuMs).toBeUndefined();
  });

  it('e-mails each level once a day, one e-mail for levels reached together', () => {
    const levels = alertLevels(DEFAULT_BRAKE_SETTING);
    expect(levels).toEqual([50, 70, 80]);
    expect(alertLevels({ ...DEFAULT_BRAKE_SETTING, enabled: false })).toEqual([50, 70, 90]);
    expect(alertLevels({ ...DEFAULT_BRAKE_SETTING, percent: 50 })).toEqual([50, 70]);
    const none = { day: '', sent: [] };
    expect(alertToSend(0.49, levels, none, '2026-11-07')).toBeNull();
    const first = alertToSend(0.75, levels, none, '2026-11-07');
    expect(first).toEqual({ level: 70, sent: { day: '2026-11-07', sent: [50, 70] } });
    const sent = first?.sent ?? none;
    expect(alertToSend(0.78, levels, sent, '2026-11-07')).toBeNull();
    expect(alertToSend(0.81, levels, sent, '2026-11-07')?.level).toBe(80);
    // A new day starts over.
    expect(alertToSend(0.55, levels, sent, '2026-11-08')?.level).toBe(50);
  });
});

describe('the monitor', () => {
  it('stores the snapshot, and a second run on the same figures changes nothing', async () => {
    const { fetchFn, queries } = fakeAnalytics({ doRequests: 10_000 });
    const first = await runLimitsMonitor(configured, NOW, fetchFn);
    expect(first.status).toBe('stored');
    // Workers Free (chosen or detected): today's 7 figures only.
    await setPlan('free');
    queries.length = 0;
    const again = await runLimitsMonitor(configured, NOW + 300_000, fetchFn);
    expect(queries).toHaveLength(LIMIT_METRICS.length);
    const rows = await readBrakeRows(env.DB);
    expect(rows.snapshot).toMatchObject({
      fetchedAt: NOW + 300_000,
      day: '2026-11-07',
      plan: 'free',
      shares: { doRequests: 0.1 },
    });
    expect(again).toMatchObject({ status: 'stored', engagedNow: false, alerted: null });
    expect(rows.state).toEqual(NO_BRAKE);
    expect(sender.sent).toEqual([]);
  });

  it('alerts once per level per day', async () => {
    await setPlan('free');
    const at = async (s: number, now: number) =>
      runLimitsMonitor(configured, now, fakeAnalytics(share('d1RowsRead', s)).fetchFn);
    expect((await at(0.55, NOW)).status).toBe('stored');
    expect(sender.sent.map((m) => m.subject)).toEqual([
      'Openlive: Cloudflare limits at 50% (D1 rows read)',
    ]);
    expect(sender.sent[0]?.to).toBe('admin@example.com');
    expect(sender.sent[0]?.text).toContain('https://openlive.example/admin/limits-brake');
    await at(0.6, NOW + 300_000);
    await at(0.55, NOW + 600_000);
    expect(sender.sent).toHaveLength(1);
    await at(0.72, NOW + 900_000);
    expect(sender.sent).toHaveLength(2);
    await at(0.75, NOW + 1_200_000);
    expect(sender.sent).toHaveLength(2);
    // The next day: the 50 % e-mail again.
    resetLimitsCache();
    await at(0.55, MIDNIGHT + 300_000);
    expect(sender.sent).toHaveLength(3);
  });

  it('engages at the threshold, puts the live room to sleep and releases at 00:00 UTC', async () => {
    await setPlan('free');
    const roomId = await newRoom();
    // The room had a stream today: the monitor finds it from D1 without waking anything.
    await env.DB.prepare(
      `INSERT INTO stream_starts (stream_id, space_id, room_id, user_id, started_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(`st_${roomId}`, SPACE_ID, roomId, USERS.member1.id, Date.now())
      .run();
    const { client } = await Client.join(roomId, USERS.member1.id);
    const closed = new Promise<{ code: number; reason: string }>((resolve) => {
      client.ws.addEventListener('close', (e) => resolve({ code: e.code, reason: e.reason }));
    });
    const now = Date.now();
    const result = await runLimitsMonitor(
      configured,
      now,
      fakeAnalytics(share('doRequests', 0.81)).fetchFn,
    );
    expect(result).toMatchObject({ status: 'stored', engagedNow: true, alerted: 80 });
    if (result.status !== 'stored') throw new Error('not stored');
    expect(result.state.engaged).toMatchObject({ metric: 'doRequests', by: 'monitor' });
    expect(result.slept?.rooms).toBeGreaterThanOrEqual(1);
    expect(result.slept?.failed).toBe(0);
    expect(await closed).toEqual({ code: 1013, reason: 'limits_brake' });
    expect(sender.sent.map((m) => m.subject)).toEqual([
      'Openlive paused: limits brake engaged (Durable Object requests)',
    ]);
    // The room deleted its alarm and stays dormant: nothing re-arms it.
    await runInDurableObject(roomStub(roomId), async (_room: RoomDO, state) => {
      expect(await state.storage.getAlarm()).toBeNull();
    });
    // The Worker refuses its sockets (the isolate's copy was updated by the run).
    const res = await upgrade(roomId, USERS.member2.id);
    const ws = res.webSocket;
    if (!ws) throw new Error('no socket');
    const refused = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.addEventListener('close', (e) => resolve({ code: e.code, reason: e.reason }));
    });
    ws.accept();
    expect(await refused).toEqual({ code: 1013, reason: 'limits_brake' });

    // The next day's run: the figures are low again, the brake releases by itself.
    const tomorrow = (result.state.engaged?.until ?? 0) + 60_000;
    const next = await runLimitsMonitor(
      configured,
      tomorrow,
      fakeAnalytics(share('doRequests', 0.01)).fetchFn,
    );
    expect(next.state).toEqual(NO_BRAKE);
    expect((await readBrakeRows(env.DB)).state).toEqual(NO_BRAKE);
  });

  it('without a token it does not query, and only lets a lapsed brake go', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const lapsed = { ...engagedByHand(NOW - 86_400_000) };
    await env.DB.prepare(
      `INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, 0)`,
    )
      .bind(BRAKE_STATE_KEY, JSON.stringify(lapsed))
      .run();
    const result = await runLimitsMonitor(env, NOW);
    expect(result).toMatchObject({ status: 'skipped', state: NO_BRAKE });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('on Paid reads the cycle from the subscription, and falls back to the admin, then the calendar', async () => {
    // Detected: the Workers Paid subscription's period (2026-10-11 to 2026-11-11).
    const detected = fakeAnalytics(
      { doRequests: 1_000 },
      { doRequests: 500_000, workerCpuMs: 9_000_000 },
      {
        subscriptions: [WORKERS_PAID, { state: 'Paid', rate_plan: { id: 'r2_paid' } }],
        cycleStart: '2026-10-11',
      },
    );
    const first = await runLimitsMonitor(configured, NOW, detected.fetchFn);
    if (first.status !== 'stored') throw new Error('not stored');
    expect(first.snapshot.plan).toBe('paid');
    expect(first.snapshot.cycle).toEqual({
      start: '2026-10-11',
      end: '2026-11-11',
      source: 'detected',
    });
    expect(first.snapshot.month).toMatchObject({ start: '2026-10-11', end: '2026-11-11' });
    expect(first.snapshot.shares).toMatchObject({ doRequests: 0.5, workerCpuMs: 0.3 });
    // Both windows also read the Worker's CPU time on Paid.
    expect(detected.queries).toHaveLength(2 * PAID_METRICS.length);
    expect(detected.sinces).toContain('2026-10-11');
    // Stored for the Realtime budget, which follows it.
    expect((await readBrakeRows(env.DB)).storedCycle).toEqual({
      start: '2026-10-11',
      end: '2026-11-11',
    });
    const quota = await instanceQuota(env.DB, new Date(NOW));
    expect(quota.cycle).toEqual({ start: '2026-10-11', end: '2026-11-11', source: 'detected' });

    // Chosen as Paid, the subscriptions unreadable (no Billing Read) and nothing stored: the
    // admin's reset day.
    await env.DB.prepare(`DELETE FROM platform_settings WHERE key = ?`)
      .bind(BILLING_CYCLE_KEY)
      .run();
    await setPlan('paid');
    await putJson('budget', { cycleResetDay: 20 });
    resetLimitsCache();
    const manual = fakeAnalytics({}, {}, { cycleStart: '2026-10-20' });
    const second = await runLimitsMonitor(configured, NOW + 300_000, manual.fetchFn);
    if (second.status !== 'stored') throw new Error('not stored');
    expect(second.snapshot.cycle).toEqual({
      start: '2026-10-20',
      end: '2026-11-20',
      source: 'manual',
    });
    expect(manual.sinces).toContain('2026-10-20');
    expect((await instanceQuota(env.DB, new Date(NOW))).cycle.source).toBe('manual');

    // No day either: the calendar month.
    await env.DB.prepare(`DELETE FROM platform_settings WHERE key = 'budget'`).run();
    const calendar = fakeAnalytics({}, {});
    const third = await runLimitsMonitor(configured, NOW + 600_000, calendar.fetchFn);
    if (third.status !== 'stored') throw new Error('not stored');
    expect(third.snapshot.cycle).toEqual({
      start: '2026-11-01',
      end: '2026-12-01',
      source: 'calendar',
    });
    expect(calendar.sinces).toContain('2026-11-01');
  });

  it('on Free asks only for the daily figures and stores no cycle, as before', async () => {
    await setPlan('free');
    await putJson(BILLING_CYCLE_KEY, { start: '2026-10-11', end: '2026-11-11' });
    const { fetchFn, queries } = fakeAnalytics(
      { doRequests: 10 },
      {},
      { subscriptions: [WORKERS_PAID] },
    );
    const result = await runLimitsMonitor(configured, NOW, fetchFn);
    if (result.status !== 'stored') throw new Error('not stored');
    expect(queries).toHaveLength(LIMIT_METRICS.length);
    expect(result.snapshot.month).toBeNull();
    expect(result.snapshot.shares.workerCpuMs).toBeUndefined();
    // A cycle detected while on Paid is forgotten: the Realtime budget follows the admin's day.
    expect((await readBrakeRows(env.DB)).storedCycle).toBeNull();
    expect((await instanceQuota(env.DB, new Date(NOW))).cycle.source).toBe('calendar');
  });

  it('engages at the per-cycle USD cap until the cycle ends', async () => {
    await setBrake({
      enabled: true,
      percent: 80,
      paid: { includedShare: false, usdPerDay: null, usdPerCycle: 1.5 },
    });
    const { fetchFn } = fakeAnalytics(
      {},
      { doRowsWritten: 52_000_000 },
      {
        subscriptions: [WORKERS_PAID],
        cycleStart: '2026-10-11',
      },
    );
    const result = await runLimitsMonitor(configured, NOW, fetchFn);
    expect(result).toMatchObject({ status: 'stored', engagedNow: true });
    expect(result.state.engaged).toMatchObject({
      metric: 'paidUsdPerCycle',
      window: 'month',
      until: Date.UTC(2026, 10, 11),
    });
    expect(sender.sent[0]?.text).toContain(
      'Overage this billing cycle: $2.00 of the $1.50 you allowed.',
    );
  });

  it('e-mails once a day when the runs have had no figures for 30 minutes', async () => {
    await setPlan('free');
    const blind = fakeAnalytics({}, {}, { failing: true });
    let last;
    for (let i = 0; i < BLIND_RUNS_ALERT; i++) {
      last = await runLimitsMonitor(configured, NOW + i * 300_000, blind.fetchFn);
      if (i < BLIND_RUNS_ALERT - 1) expect(sender.sent).toEqual([]);
    }
    expect(last).toMatchObject({ status: 'stored', blindAlerted: true, alerted: null });
    expect(sender.sent.map((m) => m.subject)).toEqual([
      'Openlive: the limits monitor has no figures from Cloudflare',
    ]);
    expect(sender.sent[0]?.text).toContain('since 2026-11-07 12:00 (UTC), 6 runs in a row');
    const rows = await readBrakeRows(env.DB);
    expect(rows.snapshot).toMatchObject({ noDataSince: NOW, blindRuns: BLIND_RUNS_ALERT });
    expect(rows.alerts).toMatchObject({ day: '2026-11-07', blind: true });
    // Once a day.
    await runLimitsMonitor(configured, NOW + 6 * 300_000, blind.fetchFn);
    expect(sender.sent).toHaveLength(1);
    // Figures again: the streak ends.
    const back = await runLimitsMonitor(
      configured,
      NOW + 7 * 300_000,
      fakeAnalytics({ doRequests: 1 }).fetchFn,
    );
    if (back.status !== 'stored') throw new Error('not stored');
    expect(back.snapshot).toMatchObject({ noDataSince: null, blindRuns: 0 });
  });

  it('runs every 5 minutes; the usage copy and sweeps keep the quarter hours', () => {
    expect(onQuarterHour(Date.UTC(2026, 10, 7, 12, 0))).toBe(true);
    expect(onQuarterHour(Date.UTC(2026, 10, 7, 12, 5))).toBe(false);
    expect(onQuarterHour(Date.UTC(2026, 10, 7, 12, 10))).toBe(false);
    expect(onQuarterHour(Date.UTC(2026, 10, 7, 12, 15))).toBe(true);
  });
});

const api = (path: string, init: RequestInit & { user?: string } = {}) =>
  exports.default.fetch(`http://localhost/api${path}`, {
    ...init,
    headers: {
      ...(init.user ? { [DEV_USER_HEADER]: init.user } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

describe('the isolate copy of the brake state', () => {
  it('shares one read between callers while it loads, and resolves them in call order', async () => {
    forgetBrakeState();
    const reads = vi.spyOn(env.DB, 'prepare');
    const order: number[] = [];
    const calls = [0, 1, 2].map((n) =>
      cachedBrakeState(env.DB).then((state) => {
        order.push(n);
        return state;
      }),
    );
    const states = await Promise.all(calls);
    expect(order).toEqual([0, 1, 2]);
    expect(new Set(states).size).toBe(1);
    expect(reads).toHaveBeenCalledTimes(1);
    // Fresh now: no read at all.
    await cachedBrakeState(env.DB);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('keeps the last state when the shared read fails, and reads again after', async () => {
    forgetBrakeState(engagedByHand(Date.now()), Date.now() - 60_000);
    const prepare = vi.spyOn(env.DB, 'prepare').mockImplementation(() => {
      throw new Error('D1 down');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const [a, b] = await Promise.all([cachedBrakeState(env.DB), cachedBrakeState(env.DB)]);
    expect(a.engaged).not.toBeNull();
    expect(b).toBe(a);
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('answers two frames sent back to back across a stale copy in order', async () => {
    const sock = await exports.default.fetch('http://localhost/ws/hub', {
      headers: { Upgrade: 'websocket', [DEV_USER_HEADER]: USERS.member1.id },
    });
    const ws = sock.webSocket;
    if (!ws) throw new Error('no socket');
    const ids: string[] = [];
    const both = new Promise<void>((resolve) => {
      ws.addEventListener('message', (e) => {
        const frame = JSON.parse(e.data as string) as { id?: string };
        if (frame.id) ids.push(frame.id);
        if (ids.length === 2) resolve();
      });
    });
    ws.accept();
    forgetBrakeState();
    // Unknown types that ask for a reply are answered with an error under their id.
    for (const id of ['first', 'second']) {
      ws.send(JSON.stringify({ id, type: 'no.such.type', payload: {} }));
    }
    await both;
    expect(ids).toEqual(['first', 'second']);
    ws.close();
  });
});

describe('while the brake holds', () => {
  async function engage() {
    const res = await api('/admin/limits/brake/engage', { method: 'POST', user: USERS.owner.id });
    expect(res.status).toBe(200);
    return (await res.json()) as { state: { engaged: { until: number; by: string } | null } };
  }

  it('refuses the routes that reach a Durable Object, with the brake reason', async () => {
    const roomId = await newRoom();
    const view = await engage();
    expect(view.state.engaged).toMatchObject({ by: 'admin', until: expect.any(Number) });
    const res = await api(`/rtc/rooms/${roomId}/session`, {
      method: 'POST',
      user: USERS.member1.id,
      body: JSON.stringify({ sessionDescription: { type: 'offer', sdp: 'v=0\r\n' } }),
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      code: 'do_quota_exceeded',
      reason: 'limits_brake',
      releasesAt: view.state.engaged?.until,
    });
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    // Hub and space sockets too, before anything else runs.
    for (const path of ['/ws/hub', `/ws/spaces/${SPACE_ID}`]) {
      const sock = await exports.default.fetch(`http://localhost${path}`, {
        headers: { Upgrade: 'websocket', [DEV_USER_HEADER]: USERS.member1.id },
      });
      expect(sock.status).toBe(101);
      const ws = sock.webSocket;
      if (!ws) throw new Error('no socket');
      const frames: string[] = [];
      const closed = new Promise<string>((resolve) => {
        ws.addEventListener('message', (e) => {
          frames.push(e.data as string);
        });
        ws.addEventListener('close', (e) => resolve(e.reason));
      });
      ws.accept();
      expect(await closed).toBe('limits_brake');
      expect(JSON.parse(frames[0] ?? '{}')).toMatchObject({
        payload: { code: 'do_quota_exceeded', reason: 'limits_brake' },
      });
    }
  });

  it('keeps login, /api/me and the admin panel working, and releases by hand', async () => {
    await engage();
    expect((await api('/me', { user: USERS.member1.id })).status).toBe(200);
    expect((await api('/admin/limits/brake', { user: USERS.owner.id })).status).toBe(200);
    expect((await api('/admin/overview', { user: USERS.owner.id })).status).toBe(200);
    expect((await api('/auth/policy')).status).toBe(200);
    // Not for anyone else.
    expect(
      (await api('/admin/limits/brake/release', { method: 'POST', user: USERS.member1.id })).status,
    ).toBe(403);
    const released = await api('/admin/limits/brake/release', {
      method: 'POST',
      user: USERS.owner.id,
    });
    expect(released.status).toBe(200);
    expect(await released.json()).toMatchObject({
      state: { engaged: null, releasedUntil: expect.any(Number) },
    });
    const roomId = await newRoom();
    const { client } = await Client.join(roomId, USERS.member1.id);
    client.ws.close();
    const audit = await env.DB.prepare(
      "SELECT action FROM audit_log WHERE action LIKE 'platform.limits_brake.%' ORDER BY created_at",
    ).all<{ action: string }>();
    expect(audit.results.map((r) => r.action)).toContain('platform.limits_brake.release');
  });

  it('lapses at its release time without waiting for the cron', async () => {
    // Engaged by hand on a day long gone: its 00:00 UTC release has passed.
    forgetBrakeState(engagedByHand(Date.UTC(2020, 0, 1)));
    const roomId = await newRoom();
    const { client } = await Client.join(roomId, USERS.member1.id);
    client.ws.close();
  });

  it('a space and a hub close an open socket with 1013 at its next message', async () => {
    // Sockets opened before the brake, in objects the cron's list does not reach (docs/adr/0054).
    for (const path of ['/ws/hub', `/ws/spaces/${SPACE_ID}`]) {
      const sock = await exports.default.fetch(`http://localhost${path}`, {
        headers: { Upgrade: 'websocket', [DEV_USER_HEADER]: USERS.member1.id },
      });
      expect(sock.status).toBe(101);
      const ws = sock.webSocket;
      if (!ws) throw new Error('no socket');
      const frames: string[] = [];
      const closed = new Promise<{ code: number; reason: string }>((resolve) => {
        ws.addEventListener('message', (e) => {
          frames.push(e.data as string);
        });
        ws.addEventListener('close', (e) => resolve({ code: e.code, reason: e.reason }));
      });
      ws.accept();
      // The brake engages in D1 only: no cron call, no brakeSleep. The object reads it at its
      // next message (nothing cached yet in this test).
      forgetBrakeState();
      await env.DB.prepare(
        `INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, 0)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
      )
        .bind(BRAKE_STATE_KEY, JSON.stringify(engagedByHand(Date.now())))
        .run();
      // Not the ping frame: the runtime answers that one without waking the object.
      ws.send('not json');
      expect(await closed).toEqual({ code: 1013, reason: 'limits_brake' });
      expect(JSON.parse(frames[0] ?? '{}')).toMatchObject({
        payload: { code: 'do_quota_exceeded', reason: 'limits_brake' },
      });
      await env.DB.prepare('DELETE FROM platform_settings WHERE key = ?')
        .bind(BRAKE_STATE_KEY)
        .run();
      forgetBrakeState();
    }
  });

  it('a space and a hub keep answering while the brake is off', async () => {
    const sock = await exports.default.fetch(`http://localhost/ws/hub`, {
      headers: { Upgrade: 'websocket', [DEV_USER_HEADER]: USERS.member1.id },
    });
    const ws = sock.webSocket;
    if (!ws) throw new Error('no socket');
    const closes: number[] = [];
    ws.addEventListener('close', (e) => closes.push(e.code));
    const reply = new Promise<string>((resolve) => {
      ws.addEventListener('message', (e) => resolve(e.data as string));
    });
    ws.accept();
    ws.send('not json');
    expect(JSON.parse(await reply)).toMatchObject({ type: 'error' });
    expect(closes).toEqual([]);
    ws.close();
  });

  it('a room alarm checks the brake itself and goes dormant', async () => {
    const roomId = await newRoom();
    const stub = roomStub(roomId);
    await runInDurableObject(stub, async (_room: RoomDO, state) => {
      await state.storage.setAlarm(Date.now() + 60_000);
    });
    forgetBrakeState(engagedByHand(Date.now()));
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, async (_room: RoomDO, state) => {
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });

  it('saves the setting, bounded, and turning it off releases it', async () => {
    await engage();
    const bad = await api('/admin/limits/brake', {
      method: 'PUT',
      user: USERS.owner.id,
      body: JSON.stringify({
        enabled: true,
        percent: 99,
        paid: { includedShare: true, usdPerDay: null },
      }),
    });
    expect(bad.status).toBe(400);
    const off = await api('/admin/limits/brake', {
      method: 'PUT',
      user: USERS.owner.id,
      body: JSON.stringify({
        enabled: false,
        percent: 60,
        paid: { includedShare: false, usdPerDay: 3 },
      }),
    });
    expect(off.status).toBe(200);
    expect(await off.json()).toMatchObject({
      setting: {
        enabled: false,
        percent: 60,
        paid: { includedShare: false, usdPerDay: 3, usdPerCycle: null },
      },
      state: { engaged: null },
      alertLevels: [50, 70, 90],
    });
    // The per-cycle cap: bounded, and kept when a client leaves it out.
    const put = (paid: object) =>
      api('/admin/limits/brake', {
        method: 'PUT',
        user: USERS.owner.id,
        body: JSON.stringify({ enabled: true, percent: 80, paid }),
      });
    expect((await put({ includedShare: true, usdPerDay: 0.05, usdPerCycle: 0 })).status).toBe(400);
    expect((await put({ includedShare: true, usdPerDay: 0.05, usdPerCycle: 1e6 })).status).toBe(
      400,
    );
    const cycle = await put({ includedShare: true, usdPerDay: 0.05, usdPerCycle: 1.5 });
    expect(await cycle.json()).toMatchObject({
      setting: { paid: { usdPerDay: 0.05, usdPerCycle: 1.5 } },
      bounds: { usdPerCycleMax: 100_000 },
    });
    const kept = await put({ includedShare: true, usdPerDay: 0.05 });
    expect(await kept.json()).toMatchObject({ setting: { paid: { usdPerCycle: 1.5 } } });
    const audit = await env.DB.prepare(
      "SELECT data_json FROM audit_log WHERE action = 'platform.limits_brake.update' ORDER BY created_at DESC LIMIT 1",
    ).first<{ data_json: string }>();
    expect(JSON.parse(audit?.data_json ?? '{}')).toMatchObject({
      from: { paid: { usdPerCycle: 1.5 } },
      to: { paid: { usdPerCycle: 1.5 } },
    });
  });

  it("a release holds back only the monitor's trigger that engaged the brake", async () => {
    await setPlan('free');
    await runLimitsMonitor(
      configured,
      Date.now(),
      fakeAnalytics(share('doRequests', 0.85)).fetchFn,
    );
    const res = await api('/admin/limits/brake/release', { method: 'POST', user: USERS.owner.id });
    expect(await res.json()).toMatchObject({
      state: { engaged: null, released: [{ metric: 'doRequests', window: 'day' }] },
    });
    // The same figure does not engage it again today; another one does.
    const same = await runLimitsMonitor(
      configured,
      Date.now(),
      fakeAnalytics(share('doRequests', 0.9)).fetchFn,
    );
    expect(same).toMatchObject({ engagedNow: false });
    const other = await runLimitsMonitor(
      configured,
      Date.now(),
      fakeAnalytics({ ...share('doRequests', 0.9), ...share('d1RowsWritten', 0.8) }).fetchFn,
    );
    expect(other).toMatchObject({ engagedNow: true });
    if (other.status !== 'stored') throw new Error('not stored');
    expect(other.state.engaged?.metric).toBe('d1RowsWritten');
  });
});
