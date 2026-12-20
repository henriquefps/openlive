// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BroadcastIcon,
  CloudIcon,
  CreditCardIcon,
  EyeSlashIcon,
  GaugeIcon,
  HandPalmIcon,
  type Icon,
  LightningSlashIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { Link, type LinkOptions } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { errorBodyOf } from '../../../api/client.ts';
import { adminStatusQuery, type StatusRange } from '../../../api/status.ts';
import { translateError } from '../../../i18n/errors.ts';
import { SettingsBadge } from '../../settings/index.ts';
import { RangeToggle, StatusUnavailableAlert, useStatusFormat } from '../../status/StatusView.tsx';
import type { PlatformState, ProtectionLayer } from './protection.tsx';

/** Cloudflare's dashboard, Billing of the signed-in account (Spend Management is under it). */
export const CLOUDFLARE_BILLING_URL = 'https://dash.cloudflare.com/?to=/:account/billing';
export const SPEND_MANAGEMENT_DOCS =
  'https://developers.cloudflare.com/billing/manage/spend-management/';

type LayerId =
  | 'viewerCeiling'
  | 'liveStreams'
  | 'viewerBrakes'
  | 'budget'
  | 'breaker'
  | 'limitsBrake'
  | 'workersPlan'
  | 'spend';

/** The layers in the order they act, from a single viewer to Cloudflare's own spending caps. */
const LAYERS: readonly {
  id: LayerId;
  icon: Icon;
  state?: ProtectionLayer;
  link?: LinkOptions;
}[] = [
  {
    id: 'viewerCeiling',
    icon: UsersThreeIcon,
    state: 'viewerCeiling',
    link: { to: '/admin/settings/$screen', params: { screen: 'streams' } },
  },
  {
    id: 'liveStreams',
    icon: BroadcastIcon,
    state: 'liveStreams',
    link: { to: '/admin/settings/$screen', params: { screen: 'streams' } },
  },
  {
    id: 'viewerBrakes',
    icon: EyeSlashIcon,
    state: 'viewerBrakes',
    link: { to: '/admin/settings/$screen', params: { screen: 'viewers' } },
  },
  {
    id: 'budget',
    icon: GaugeIcon,
    state: 'budget',
    link: { to: '/admin/settings/$screen', params: { screen: 'budget' } },
  },
  {
    id: 'breaker',
    icon: LightningSlashIcon,
    state: 'breaker',
    link: { to: '/admin/$screen', params: { screen: 'breaker' } },
  },
  {
    id: 'limitsBrake',
    icon: HandPalmIcon,
    state: 'limitsBrake',
    link: { to: '/admin/$screen', params: { screen: 'limits-brake' } },
  },
  {
    id: 'workersPlan',
    icon: CloudIcon,
    state: 'workersPlan',
    link: { to: '/admin/settings/$screen', params: { screen: 'cloudflare' } },
  },
  { id: 'spend', icon: CreditCardIcon },
];

const LINK =
  'inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:size-4';

/**
 * /admin/how-it-works: the cost protection layers in the order they act, what each stops and
 * when, each with its state now and a way to its own screen (PLANO 15, ADRs 0005, 0037, 0053, 0054).
 */
export function HowItWorks({ state }: { state: PlatformState }) {
  const { t } = useTranslation();
  return (
    <>
      <ol className="flex flex-col gap-3" data-testid="protection-layers">
        {LAYERS.map(({ id, icon: LayerIcon, state: key, link }, index) => {
          const now = key ? state[key] : undefined;
          return (
            <li
              key={id}
              className="flex flex-col gap-2 rounded-lg border bg-card p-4"
              data-layer={id}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
                  {index + 1}
                </span>
                <LayerIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <h3 className="min-w-0 flex-1 text-[0.9375rem] font-medium">
                  {t(`admin.platform.howItWorks.layers.${id}.title`)}
                </h3>
                {now?.badge}
                {now?.value && (
                  <span className="text-sm text-muted-foreground" data-testid={`layer-value-${id}`}>
                    {now.value}
                  </span>
                )}
              </div>
              <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t('admin.platform.howItWorks.stops')}</dt>
                <dd className="text-pretty">{t(`admin.platform.howItWorks.layers.${id}.stops`)}</dd>
                <dt className="text-muted-foreground">{t('admin.platform.howItWorks.when')}</dt>
                <dd className="text-pretty">{t(`admin.platform.howItWorks.layers.${id}.when`)}</dd>
              </dl>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {link ? (
                  <Link {...link} {...(now?.hash ? { hash: now.hash } : {})} className={LINK}>
                    {t('admin.platform.howItWorks.open')}
                    <ArrowRightIcon aria-hidden />
                  </Link>
                ) : (
                  <>
                    <a
                      href={CLOUDFLARE_BILLING_URL}
                      target="_blank"
                      rel="noreferrer"
                      className={LINK}
                    >
                      {t('admin.platform.howItWorks.openCloudflare')}
                      <ArrowUpRightIcon aria-hidden />
                    </a>
                    <a
                      href={SPEND_MANAGEMENT_DOCS}
                      target="_blank"
                      rel="noreferrer"
                      className={LINK}
                    >
                      {t('admin.platform.howItWorks.docs')}
                      <ArrowUpRightIcon aria-hidden />
                    </a>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <section className="flex flex-col gap-2" aria-labelledby="protection-relate">
        <h3 id="protection-relate" className="text-base font-medium">
          {t('admin.platform.howItWorks.relateTitle')}
        </h3>
        <p className="text-[0.9375rem] text-pretty">{t('admin.platform.howItWorks.relate')}</p>
      </section>
    </>
  );
}

/**
 * /admin/breaker: the per-object circuit breaker (docs/adr/0053). Nothing to set; its state is
 * always on, and the trips come from the status metrics (one Analytics Engine point per trip).
 */
export function BreakerPanel({ state }: { state: PlatformState }) {
  const { t, number } = useStatusFormat();
  const [range, setRange] = useState<StatusRange>('24h');
  const status = useQuery(adminStatusQuery(range));
  const data = status.data;
  return (
    <>
      <section className="flex flex-col gap-2" aria-labelledby="breaker-state">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="breaker-state" className="text-base font-medium">
            {t('admin.platform.breaker.stateTitle')}
          </h3>
          <SettingsBadge tone="ok">{t('admin.platform.value.alwaysOn')}</SettingsBadge>
        </div>
        <p className="text-[0.9375rem] text-pretty text-muted-foreground">
          {t('admin.platform.breaker.alwaysOn')}
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="breaker-trips">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="breaker-trips" className="text-base font-medium">
              {t('admin.platform.breaker.tripsTitle')}
            </h3>
            {range === '24h' && state.breaker.badge}
          </div>
          <RangeToggle value={range} onChange={setRange} />
        </div>
        {status.isError ? (
          <Alert variant="destructive">
            <AlertDescription>{translateError(errorBodyOf(status.error), t)}</AlertDescription>
          </Alert>
        ) : !data ? (
          <Skeleton className="h-16 w-full" />
        ) : !data.available ? (
          <StatusUnavailableAlert status={data} />
        ) : !data.summary.breakerTrips?.length ? (
          <p className="text-[0.9375rem] text-muted-foreground" data-testid="breaker-no-trips">
            {t('metrics.breaker.none')}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t('metrics.breaker.hint')}</p>
            <ol className="flex flex-col divide-y rounded-lg border" data-testid="breaker-trips">
              {data.summary.breakerTrips.map((b) => (
                <li
                  key={`${b.object}/${b.cause}`}
                  className="flex items-center justify-between gap-4 px-3 py-2"
                >
                  <code className="truncate font-mono text-[0.8125rem]">
                    {b.object} · {b.cause}
                  </code>
                  <span className="tabular-nums text-warning">{number(b.count)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        <p className="text-[0.8125rem] text-muted-foreground">
          {t('admin.platform.breaker.tripsHint')}
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="breaker-what">
        <h3 id="breaker-what" className="text-base font-medium">
          {t('admin.platform.breaker.whatTitle')}
        </h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[0.9375rem] text-pretty">
          <li>{t('admin.platform.breaker.what.alarms')}</li>
          <li>{t('admin.platform.breaker.what.requests')}</li>
          <li>{t('admin.platform.breaker.what.messages')}</li>
          <li>{t('admin.platform.breaker.what.socket')}</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="breaker-effect">
        <h3 id="breaker-effect" className="text-base font-medium">
          {t('admin.platform.breaker.effectTitle')}
        </h3>
        <p className="text-[0.9375rem] text-pretty">{t('admin.platform.breaker.effect')}</p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="breaker-why">
        <h3 id="breaker-why" className="text-base font-medium">
          {t('admin.platform.breaker.whyTitle')}
        </h3>
        <p className="text-[0.9375rem] text-pretty">{t('admin.platform.breaker.why')}</p>
      </section>
    </>
  );
}
