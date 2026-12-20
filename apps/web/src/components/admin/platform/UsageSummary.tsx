// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Progress } from '@/components/ui/progress';
import type { Overview } from '../../../api/admin.ts';
import { formatDate } from '../../../i18n/format.ts';
import { formatGigabytes, formatUsd } from '../format.ts';

// /admin/usage: the billing cycle's usage across spaces (PLANO 15 brake 1).

const LEVEL_TONE = {
  ok: 'default',
  warn_70: 'warning',
  warn_90: 'warning',
  warn_100: 'destructive',
} as const;

export function UsageSummary({ data }: { data: Overview }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const { quota, usage, cycle } = data;
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const used =
    quota.quotaGB === null
      ? t('admin.overview.usedNoLimit', { used: formatGigabytes(quota.usedGB, locale, 0) })
      : t('admin.overview.usedOf', {
          used: whole.format(quota.usedGB),
          quota: formatGigabytes(quota.quotaGB, locale, 0),
        });
  // The day the next cycle starts (`end` is exclusive).
  const turnsOver = Date.parse(`${cycle.end}T00:00:00Z`);
  return (
    <div className="flex flex-col gap-4" data-testid="usage-summary">
      <p className="text-[0.9375rem] tabular-nums" data-testid="quota-strip">
        {[
          used,
          t('admin.overview.strip.soFar', { usd: formatUsd(quota.cost.usd, locale) }),
          t('admin.overview.strip.projected', {
            usd: formatUsd(quota.projection.cost.usd, locale),
          }),
        ].join(' · ')}
      </p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-lg border bg-card p-4">
        <Metric label={t('admin.overview.used')}>
          <dd className="text-2xl font-semibold tabular-nums">{used}</dd>
          {quota.usedFraction !== null && (
            <dd>
              <Progress
                value={Math.min(100, quota.usedFraction * 100)}
                tone={LEVEL_TONE[quota.level]}
                aria-label={t('admin.overview.used')}
                className="w-full max-w-sm"
              />
            </dd>
          )}
        </Metric>
        <Metric label={t('admin.overview.measured')}>
          <dd className="text-[0.9375rem] tabular-nums">
            {t('admin.overview.estimate', { value: formatGigabytes(usage.estimatedGB, locale) })}
          </dd>
          <dd className="text-[0.9375rem] tabular-nums text-muted-foreground">
            {usage.realGB === null
              ? t('admin.overview.realNone')
              : t('admin.overview.real', { value: formatGigabytes(usage.realGB, locale) })}
          </dd>
        </Metric>
        <Metric label={t('admin.overview.daysLeft')}>
          <dd className="text-2xl font-semibold tabular-nums">
            {t('admin.overview.daysLeftValue', { count: cycle.daysLeft })}
          </dd>
          <dd className="text-[0.8125rem] text-muted-foreground">
            {t('admin.overview.cycleEnds', {
              date: formatDate(turnsOver, locale, { dateStyle: 'medium', timeZone: 'UTC' }),
            })}
          </dd>
        </Metric>
        <Metric label={t('admin.overview.cost')}>
          <dd
            className={
              quota.cost.usd > 0
                ? 'text-2xl font-semibold text-destructive tabular-nums'
                : 'text-2xl font-semibold tabular-nums'
            }
          >
            {formatUsd(quota.cost.usd, locale)}
          </dd>
          <dd className="text-[0.8125rem] text-muted-foreground">
            {quota.cost.gbAboveFree > 0
              ? t('admin.overview.costDetail', {
                  value: formatGigabytes(quota.cost.gbAboveFree, locale),
                })
              : t('admin.overview.withinFree')}
          </dd>
        </Metric>
        <Metric label={t('admin.overview.projected')}>
          <dd
            className={
              quota.projection.cost.usd > 0
                ? 'text-2xl font-semibold text-warning tabular-nums'
                : 'text-2xl font-semibold tabular-nums'
            }
          >
            {formatUsd(quota.projection.cost.usd, locale)}
          </dd>
          <dd className="text-[0.8125rem] text-muted-foreground">
            {t(
              quota.projection.cappedAtLimit
                ? 'admin.overview.projectedCapped'
                : 'admin.overview.projectedDetail',
              { value: formatGigabytes(quota.projection.projectedGB, locale, 0) },
            )}
          </dd>
        </Metric>
      </dl>
      <p className="text-sm text-muted-foreground">
        {t(`admin.overview.source.${quota.source}`)}{' '}
        {quota.quotaGB === null
          ? t('admin.overview.mode.unlimited')
          : t(`admin.overview.mode.${quota.mode}`)}
        {quota.quotaGB !== null && !quota.autoEconomy && ` ${t('admin.overview.noEconomy')}`}
      </p>
    </div>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 first:col-span-2">
      <dt className="eyebrow text-muted-foreground">{label}</dt>
      {children}
    </div>
  );
}
