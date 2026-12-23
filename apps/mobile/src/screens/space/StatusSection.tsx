// SPDX-License-Identifier: AGPL-3.0-only
import {
  STATUS_RANGES,
  type StatusRange,
  type StatusSummary,
  type StatusUnavailable,
} from '@openlive/client';
import { ChartLine, Key, WarningCircle } from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui.tsx';
import { ChoiceRow, Group, GroupedPage, ListRow, Skeleton } from '../../components/ui/index.ts';
import { isEmptySummary, isSlowStart } from '../../lib/status-view.ts';
import { useSpaceStatus } from '../../space-queries.ts';
import { Hint, QueryFailure, type SectionProps } from './shared.tsx';

/** The space status (owners and admins): the same read-only numbers as the web's StatusTab. */
export function StatusSection({ origin, space, page }: SectionProps) {
  const { t } = useTranslation();
  const [range, setRange] = useState<StatusRange>('24h');
  const status = useSpaceStatus(origin, space.id, range);
  return (
    <GroupedPage {...page} intro={t('metrics.spaceIntro')}>
      <Group title={t('metrics.range.label')} accessibilityRole="radiogroup">
        {STATUS_RANGES.map((r) => (
          <ChoiceRow
            key={r}
            title={t(`metrics.range.${r}`)}
            selected={r === range}
            onSelect={() => setRange(r)}
          />
        ))}
      </Group>
      {status.isError && status.data === undefined ? (
        <QueryFailure error={status.error} onRetry={() => void status.refetch()} />
      ) : !status.data ? (
        <Skeleton height={160} />
      ) : status.data.available ? (
        <SummaryGroups summary={status.data.summary} />
      ) : (
        <UnavailableGroup status={status.data} />
      )}
    </GroupedPage>
  );
}

function UnavailableGroup({ status }: { status: StatusUnavailable }) {
  const { t } = useTranslation();
  const [icon, title, hint] =
    status.reason === 'not_configured'
      ? ([
          ChartLine,
          t('metrics.unavailable.notConfigured'),
          t('metrics.unavailable.notConfiguredHint', { missing: status.missing.join(', ') }),
        ] as const)
      : status.reason === 'permission'
        ? ([
            Key,
            t('metrics.unavailable.permission'),
            t('metrics.unavailable.permissionHint', { permission: status.permission }),
          ] as const)
        : ([
            WarningCircle,
            t('metrics.unavailable.failed'),
            t('metrics.unavailable.failedHint'),
          ] as const);
  return (
    <Group>
      <ListRow icon={icon} title={title} description={hint} />
    </Group>
  );
}

/** One number; `bad` puts it in a warning badge. */
function Metric({
  label,
  value,
  bad = false,
  notes = [],
}: {
  label: string;
  value: string;
  bad?: boolean;
  notes?: string[];
}) {
  return (
    <ListRow
      title={label}
      description={notes.join('\n') || undefined}
      value={bad ? undefined : value}
      trailing={bad ? <Badge tone="warning" label={value} /> : undefined}
    />
  );
}

/** One range's numbers (the web's StatusSummaryView). */
function SummaryGroups({ summary }: { summary: StatusSummary }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const number = (n: number, digits = 0) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  const percent = (fraction: number) =>
    new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(fraction);
  const none = t('metrics.none');
  const orNone = (n: number | null, digits = 0) => (n === null ? none : number(n, digits));
  const ms = (value: number | null) =>
    value === null ? none : t('metrics.ms', { value: number(value) });
  const { ttff, helper } = summary;
  return (
    <>
      {isEmptySummary(summary) ? <Hint>{t('metrics.empty')}</Hint> : null}
      <Group>
        <Metric
          label={t('metrics.ttff')}
          value={ms(ttff.medianMs)}
          bad={isSlowStart(ttff.medianMs)}
          notes={[
            t('metrics.ttffDetail', { p90: ms(ttff.p90Ms), count: ttff.count }),
            ...(ttff.prepull.count > 0
              ? [
                  t('metrics.ttffByStart', {
                    prepull: ms(ttff.prepull.medianMs),
                    click: ms(ttff.click.medianMs),
                  }),
                ]
              : []),
          ]}
        />
        <Metric
          label={t('metrics.freezes')}
          value={orNone(summary.freezesPerHour, 1)}
          notes={[t('metrics.reconnects', { count: summary.reconnects })]}
        />
        <Metric label={t('metrics.viewerMinutes')} value={number(summary.viewerMinutes)} />
        <Metric
          label={t('metrics.drops')}
          value={summary.dropRate === null ? none : percent(summary.dropRate)}
          bad={summary.streamsDropped > 0}
          notes={[
            t('metrics.dropsDetail', {
              dropped: summary.streamsDropped,
              count: summary.streamsEnded,
            }),
          ]}
        />
      </Group>
      <Group title={t('metrics.helper.title')}>
        {helper.minutes === 0 ? (
          <ListRow title={t('metrics.helper.none')} />
        ) : (
          <>
            <Metric label={t('metrics.helper.minutes')} value={number(helper.minutes)} />
            {/* Too long for half a row, so under its label. */}
            <ListRow
              title={t('metrics.helper.fps')}
              description={t('metrics.helper.fpsValue', {
                sent: orNone(helper.sentFps, 1),
                captured: orNone(helper.capturedFps, 1),
              })}
            />
            <Metric
              label={t('metrics.helper.bitrate')}
              value={helper.sentKbps === null ? none : formatKbps(helper.sentKbps, locale)}
            />
            <Metric
              label={t('metrics.helper.cpu')}
              value={
                helper.cpuPct === null
                  ? none
                  : t('metrics.percentOfCore', { value: number(helper.cpuPct, 1) })
              }
            />
            <Metric
              label={t('metrics.helper.keyframes')}
              value={orNone(helper.keyframeRequestsPerHour, 1)}
            />
            <Metric
              label={t('metrics.helper.idr')}
              value={
                helper.idrMaxBytes === null || helper.idrMaxBytes === 0
                  ? none
                  : t('metrics.kilobytes', { value: number(helper.idrMaxBytes / 1000) })
              }
            />
          </>
        )}
      </Group>
      <Group
        title={t('metrics.errors.title')}
        footnote={
          summary.decodeErrors > 0
            ? t('metrics.errors.decode', { count: summary.decodeErrors })
            : undefined
        }
      >
        {summary.topErrors.length === 0 ? (
          <ListRow title={t('metrics.errors.none')} />
        ) : (
          summary.topErrors.map((e) => (
            <Metric key={e.code} label={e.code} value={number(e.count)} />
          ))
        )}
      </Group>
    </>
  );
}

/** The web's formatBitrate: megabits from 1 Mbps up, kilobits below. */
function formatKbps(kbps: number, locale: string): string {
  const bps = kbps * 1000;
  return Math.abs(bps) >= 1_000_000
    ? new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: 'megabit-per-second',
        maximumFractionDigits: 1,
      }).format(bps / 1_000_000)
    : new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: 'kilobit-per-second',
        maximumFractionDigits: 0,
      }).format(bps / 1000);
}
