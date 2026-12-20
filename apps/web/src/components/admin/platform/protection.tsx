// SPDX-License-Identifier: AGPL-3.0-only
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { overviewQuery, settingsQuery } from '../../../api/admin.ts';
import { onboardingQuery, ONBOARDING_STEPS } from '../../../api/onboarding.ts';
import {
  adminStatusQuery,
  brakeQuery,
  LIMIT_CRITICAL_RATIO,
  LIMIT_WARN_RATIO,
  limitsQuery,
} from '../../../api/status.ts';
import { SettingsBadge } from '../../settings/index.ts';
import { BRAKE_NO_DATA_HASH } from '../../status/LimitsBrake.tsx';
import { formatGigabytes, formatUsd } from '../format.ts';

// The current state of each cost protection layer and of the other platform rows, as the
// platform list and the "How cost protection works" screen show it: a value (what it is set to)
// and a badge (on, off, engaged, not configured, working, no data). Read from the queries the
// platform page loaded before it was a list (overview, settings, brake snapshot, status, limits,
// onboarding): no new request, and the brake's figures are the monitor's stored snapshot, so
// nothing here asks Cloudflare.

export interface RowState {
  value?: string | undefined;
  badge?: ReactNode;
  /** Replaces the row's usual hint when the state needs saying (the brake has no figures). */
  hint?: string | undefined;
  /**
   * The row's screen should open at its "no figures" explanation (the brake's No data badge):
   * the hash of the link (BRAKE_NO_DATA_HASH).
   */
  hash?: string | undefined;
}

export type ProtectionLayer =
  | 'usage'
  | 'viewerCeiling'
  | 'liveStreams'
  | 'viewerBrakes'
  | 'budget'
  | 'atLimit'
  | 'breaker'
  | 'limitsBrake'
  | 'workersPlan'
  | 'limits'
  | 'spaces'
  | 'setup';

export type PlatformState = Record<ProtectionLayer, RowState>;

const LEVEL_TONE = {
  ok: 'neutral',
  warn_70: 'warning',
  warn_90: 'warning',
  warn_100: 'danger',
} as const;

export function usePlatformState(): PlatformState {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
  const overview = useQuery(overviewQuery).data;
  const settings = useQuery(settingsQuery).data;
  const brake = useQuery(brakeQuery);
  const status = useQuery(adminStatusQuery('24h'));
  const limits = useQuery(limitsQuery).data;
  const onboarding = useQuery(onboardingQuery).data;
  const badge = (tone: 'neutral' | 'ok' | 'warning' | 'danger', text: string) => (
    <SettingsBadge tone={tone}>{text}</SettingsBadge>
  );

  const quota = overview?.quota;
  const usage: RowState = quota
    ? {
        value:
          quota.quotaGB === null
            ? formatGigabytes(quota.usedGB, locale, 0)
            : t('admin.overview.usedOf', {
                used: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
                  quota.usedGB,
                ),
                quota: formatGigabytes(quota.quotaGB, locale, 0),
              }),
        hint: t('admin.platform.rows.usageHint', {
          usd: formatUsd(quota.cost.usd, locale),
          projected: formatUsd(quota.projection.cost.usd, locale),
        }),
      }
    : {};
  const budget: RowState = quota
    ? quota.quotaGB === null
      ? { value: t('admin.platform.value.unlimited') }
      : {
          value: formatGigabytes(quota.quotaGB, locale, 0),
          badge:
            quota.level === 'warn_100'
              ? badge('danger', t('admin.platform.value.limitReached'))
              : badge(
                  LEVEL_TONE[quota.level],
                  t('admin.platform.value.used', {
                    share: percent.format(quota.usedFraction ?? 0),
                  }),
                ),
        }
    : {};
  const atLimit: RowState = quota
    ? quota.quotaGB === null
      ? { value: t('admin.platform.value.unlimited') }
      : {
          value: t(
            quota.mode === 'block'
              ? 'admin.platform.value.block'
              : 'admin.platform.value.alertsOnly',
          ),
          ...(quota.mode === 'alerts_only'
            ? { badge: badge('warning', t('admin.platform.value.alertsOnly')) }
            : {}),
          hint: t(
            quota.autoEconomy ? 'admin.platform.value.economy' : 'admin.platform.value.noEconomy',
          ),
        }
    : {};
  // The badge repeats the value only when it is a warning (alerts only means billing goes on).
  if (atLimit.badge) delete atLimit.value;

  const viewerCeiling: RowState = settings
    ? { value: t('admin.platform.value.viewers', { count: settings.maxViewersPerStream }) }
    : {};
  // The instance-wide cap (docs/adr/0056): "N of M live" from the overview while it is set (the
  // count is kept only then), "No limit" while it is off, the default.
  const live = overview?.liveStreams;
  const cap = live ? live.limit : settings ? (settings.maxLiveStreams ?? null) : undefined;
  const liveStreams: RowState =
    cap === undefined
      ? {}
      : cap === null
        ? { value: t('admin.platform.value.unlimited') }
        : live?.count != null
          ? {
              value: t('admin.platform.value.liveStreams', {
                live: new Intl.NumberFormat(locale).format(live.count),
                limit: new Intl.NumberFormat(locale).format(cap),
              }),
              ...(live.count >= cap
                ? { badge: badge('warning', t('admin.platform.value.liveFull')) }
                : {}),
            }
          : { value: t('admin.platform.value.liveCap', { count: cap }) };

  const viewerBrakesOn = settings
    ? [settings.backgroundPause, settings.idleCheck].filter(Boolean).length
    : 0;
  const viewerBrakes: RowState = settings
    ? viewerBrakesOn === 0
      ? { badge: badge('warning', t('admin.platform.value.off')) }
      : { value: t('admin.platform.value.brakesOn', { on: viewerBrakesOn, total: 2 }) }
    : {};

  // The breaker is always on; what can be known is whether it tripped (from the status metrics).
  const breaker: RowState = { value: t('admin.platform.value.alwaysOn') };
  if (status.isError) breaker.badge = badge('neutral', t('admin.platform.value.noData'));
  else if (status.data && !status.data.available) {
    breaker.badge = badge(
      'neutral',
      t(
        status.data.reason === 'unavailable'
          ? 'admin.platform.value.noData'
          : 'admin.platform.value.notConfigured',
      ),
    );
  } else if (status.data?.available) {
    const trips = (status.data.summary.breakerTrips ?? []).reduce((n, b) => n + b.count, 0);
    breaker.badge =
      trips > 0
        ? badge('warning', t('admin.platform.value.trips', { count: trips }))
        : badge('ok', t('admin.platform.value.working'));
  }

  const view = brake.data;
  const limitsBrake: RowState = {};
  if (brake.isError) limitsBrake.badge = badge('neutral', t('admin.platform.value.noData'));
  else if (view) {
    const { setting, state, snapshot } = view;
    const share = percent.format(setting.percent / 100);
    const paid = (snapshot?.plan ?? limits?.plan.effective) === 'paid';
    limitsBrake.value = !paid
      ? t('admin.platform.value.brakeFree', { share })
      : [
          setting.paid.includedShare
            ? t('admin.platform.value.brakePaid', { share })
            : t('admin.platform.value.brakePaidDaily'),
          setting.paid.usdPerDay !== null &&
            t('admin.platform.value.brakePaidUsd', {
              usd: formatUsd(setting.paid.usdPerDay, locale),
            }),
          setting.paid.usdPerCycle != null &&
            t('admin.platform.value.brakePaidCycleUsd', {
              usd: formatUsd(setting.paid.usdPerCycle, locale),
            }),
        ]
          .filter(Boolean)
          .join(' · ');
    if (state.engaged) {
      limitsBrake.badge = badge('danger', t('admin.limits.brake.state.engaged'));
      limitsBrake.value = t('admin.platform.value.brakeUntil', {
        time: timeFormat.format(state.engaged.until),
      });
    } else if (!setting.enabled) {
      limitsBrake.badge = badge('warning', t('admin.limits.brake.state.off'));
      delete limitsBrake.value;
    } else if (state.releasedUntil !== null) {
      limitsBrake.badge = badge('warning', t('admin.limits.brake.state.released'));
      // Only the trigger that engaged it is held back (docs/adr/0054); say which.
      const held = [...new Set((state.released ?? []).map((r) => r.metric))];
      if (held.length > 0) {
        limitsBrake.hint = t('admin.platform.value.brakeReleased', {
          metric: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
            held.map((m) => t(`admin.limits.metric.${m}`)),
          ),
          time: timeFormat.format(state.releasedUntil),
        });
      }
    } else if (!snapshot) {
      // Armed, but blind: the monitor has stored no figures (no token, or not run yet).
      limitsBrake.badge = badge('warning', t('admin.platform.value.noData'));
      limitsBrake.hint = t('admin.limits.brake.noSnapshot');
      limitsBrake.hash = BRAKE_NO_DATA_HASH;
    } else if ((snapshot.blindRuns ?? 0) > 0) {
      // Armed, but its last runs read no figure: it cannot engage by itself (the admins are
      // e-mailed after 6 runs).
      limitsBrake.badge = badge('warning', t('admin.platform.value.noData'));
      limitsBrake.hint = t('admin.platform.value.brakeBlind', {
        time: timeFormat.format(snapshot.noDataSince ?? snapshot.fetchedAt),
      });
      limitsBrake.hash = BRAKE_NO_DATA_HASH;
    } else {
      limitsBrake.badge = badge('ok', t('admin.limits.brake.state.armed'));
    }
  }

  // The highest share of any limit in the monitor's last snapshot (no Cloudflare query).
  const shares = Object.values(view?.snapshot?.shares ?? {}).filter(
    (s): s is number => typeof s === 'number',
  );
  const highest = shares.length > 0 ? Math.max(...shares) : null;
  const limitsRow: RowState =
    view && highest === null
      ? { badge: badge('neutral', t('admin.platform.value.noData')) }
      : highest !== null
        ? {
            value: t('admin.platform.value.highest', { share: percent.format(highest) }),
            ...(highest >= LIMIT_CRITICAL_RATIO
              ? { badge: badge('danger', percent.format(highest)) }
              : highest >= LIMIT_WARN_RATIO
                ? { badge: badge('warning', percent.format(highest)) }
                : {}),
          }
        : {};
  if (limitsRow.badge && limitsRow.value) delete limitsRow.value;

  const plan = limits?.plan;
  const workersPlan: RowState = plan
    ? plan.effective === null
      ? { badge: badge('warning', t('admin.platform.value.planUnknown')) }
      : {
          value: t(`admin.limits.plan.${plan.effective}`),
          hint: t(
            plan.setting === 'detect'
              ? 'admin.platform.value.planDetected'
              : 'admin.platform.value.planChosen',
          ),
        }
    : {};

  const spaceList = overview?.spaces;
  const suspended = spaceList?.filter((s) => s.suspendedAt !== null).length ?? 0;
  const spaces: RowState = spaceList
    ? {
        value: t('admin.platform.value.spaces', { count: spaceList.length }),
        ...(suspended > 0
          ? { badge: badge('warning', t('admin.platform.value.suspended', { count: suspended })) }
          : {}),
      }
    : {};

  const setup: RowState = onboarding
    ? onboarding.completedAt !== null
      ? { badge: badge('ok', t('admin.platform.value.setupDone')) }
      : {
          badge: badge(
            'warning',
            t('admin.platform.value.setupStep', { step: onboarding.step, total: ONBOARDING_STEPS }),
          ),
          ...(onboarding.skippedAt !== null
            ? { value: t('admin.platform.value.setupSkipped') }
            : {}),
        }
    : {};

  return {
    usage,
    viewerCeiling,
    liveStreams,
    viewerBrakes,
    budget,
    atLimit,
    breaker,
    limitsBrake,
    workersPlan,
    limits: limitsRow,
    spaces,
    setup,
  };
}
