// SPDX-License-Identifier: AGPL-3.0-only
import { ArrowRightIcon, HandPalmIcon, PlayIcon, WarningIcon } from '@phosphor-icons/react';
import { type UseMutationResult, useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { errorBodyOf } from '../../api/client.ts';
import {
  type BrakeMetric,
  type BrakeSetting,
  type BrakeView,
  brakeQuery,
  engageBrake,
  LIMIT_METRICS,
  type LimitsSnapshot,
  releaseBrake,
  saveBrakeSetting,
} from '../../api/status.ts';
import { translateError } from '../../i18n/errors.ts';
import { formatUsd } from '../admin/format.ts';
import { SettingsScreenFooter } from '../settings/index.ts';
import { useCycleLine } from './cycle.ts';
import { StatusBadge } from '../StatusBadge.tsx';

/**
 * /admin/limits-brake: the limits brake (docs/adr/0054). The monitor's last snapshot (stored every
 * 5 minutes, so opening the screen asks Cloudflare nothing), the brake's state with release /
 * engage, and its setting: the share it engages at, the Workers Paid budget (USD per day and per
 * billing cycle), and the off switch, saved on request from the screen's footer. Parts are
 * siblings of the screen, so the footer is the screen's own (SettingsScreenFooter). It opens with
 * what it covers (Workers and Durable Objects, what Cloudflare's spend caps cover), so it is not
 * taken for the monthly limit (Realtime bandwidth).
 */
export function LimitsBrake() {
  const { t } = useTranslation();
  const brake = useQuery(brakeQuery);
  // Here, not in the form: the form remounts on the setting it saved, and must still say so.
  const save = useMutation({ mutationFn: saveBrakeSetting });
  if (brake.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{translateError(errorBodyOf(brake.error), t)}</AlertDescription>
      </Alert>
    );
  }
  if (!brake.data) return <Skeleton className="h-40 w-full" />;
  return (
    <>
      <Scope />
      <State view={brake.data} />
      <Snapshot view={brake.data} />
      {/* Remounted when the stored setting changes, so the form starts from it. */}
      <Setting key={JSON.stringify(brake.data.setting)} view={brake.data} save={save} />
    </>
  );
}

function useFormat() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });
  /** The names of the triggers a release holds back ("D1 rows written and Worker requests"). */
  const metrics = (released: readonly { metric: BrakeMetric }[]) =>
    list.format([...new Set(released.map((r) => t(`admin.limits.metric.${r.metric}`)))]);
  return { t, locale, percent, dateTime, metrics };
}

/** The API's bound on the per-cycle USD cap (bounds.usdPerCycleMax), for an older answer. */
const USD_PER_CYCLE_MAX = 100_000;

/** The anchor of the "no figures" explanation: the platform rows' No data badge opens it. */
export const BRAKE_NO_DATA_HASH = 'no-data';

/** The next 00:00 UTC after `now`: until when a release by hand holds (docs/adr/0054). */
const nextUtcMidnight = (now: number) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

/**
 * What this brake covers, in one line, against the monthly limit: the two are told apart here and
 * on the monthly limit's screen, since one is Workers and Durable Objects (Cloudflare's spend caps
 * cover them) and the other Realtime bandwidth (billed per GB, no spend cap).
 */
function Scope() {
  const { t } = useTranslation();
  return (
    <p className="text-sm text-pretty text-muted-foreground" data-testid="brake-scope">
      {t('admin.limits.brake.scope')}{' '}
      <Link
        to="/admin/settings/$screen"
        params={{ screen: 'budget' }}
        className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline [&>svg]:size-3.5"
      >
        {t('admin.limits.brake.scopeLink')}
        <ArrowRightIcon aria-hidden />
      </Link>
    </p>
  );
}

/** Armed, engaged since (by which figure) or released, with the buttons. */
function State({ view }: { view: BrakeView }) {
  const { t, locale, percent, dateTime } = useFormat();
  const { metrics } = useFormat();
  const [confirm, setConfirm] = useState(false);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const release = useMutation({
    mutationFn: releaseBrake,
    onSuccess: () => setConfirmRelease(false),
  });
  const engage = useMutation({ mutationFn: engageBrake, onSuccess: () => setConfirm(false) });
  const { engaged, releasedUntil } = view.state;
  const error = release.error ?? engage.error;
  const what = engaged
    ? engaged.metric === null
      ? t('admin.limits.brake.byHand')
      : engaged.metric === 'paidUsdPerDay'
        ? t('admin.limits.brake.byUsd', {
            usd: formatUsd(view.setting.paid.usdPerDay ?? 0, locale),
          })
        : engaged.metric === 'paidUsdPerCycle'
          ? t('admin.limits.brake.byUsdCycle', {
              usd: formatUsd(view.setting.paid.usdPerCycle ?? 0, locale),
            })
          : t('admin.limits.brake.byMetric', {
              metric: t(`admin.limits.metric.${engaged.metric}`),
              share: percent.format(engaged.share ?? 0),
            })
    : null;
  // A release holds back only the trigger that engaged it (none when engaged by hand); a state
  // stored before the list existed holds nothing back (docs/adr/0054).
  const released = view.state.released ?? [];
  const releaseUntil = dateTime.format(nextUtcMidnight(view.now));
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="brake-state">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {engaged ? (
              <StatusBadge tone="failed">{t('admin.limits.brake.state.engaged')}</StatusBadge>
            ) : !view.setting.enabled ? (
              <StatusBadge tone="warning">{t('admin.limits.brake.state.off')}</StatusBadge>
            ) : releasedUntil !== null ? (
              <StatusBadge tone="warning">{t('admin.limits.brake.state.released')}</StatusBadge>
            ) : (
              <StatusBadge tone="ok">{t('admin.limits.brake.state.armed')}</StatusBadge>
            )}
          </div>
          <span className="text-sm text-muted-foreground">
            {engaged
              ? t('admin.limits.brake.engagedSince', {
                  since: dateTime.format(engaged.since),
                  what,
                  until: dateTime.format(engaged.until),
                })
              : releasedUntil !== null
                ? released.length > 0
                  ? t('admin.limits.brake.releasedUntil', {
                      time: dateTime.format(releasedUntil),
                      metric: metrics(released),
                    })
                  : t('admin.limits.brake.releasedNothing', {
                      time: dateTime.format(releasedUntil),
                    })
                : view.setting.enabled
                  ? t('admin.limits.brake.armedAt', {
                      share: percent.format(view.setting.percent / 100),
                    })
                  : t('admin.limits.brake.offHint')}
          </span>
        </div>
        {engaged ? (
          <Button onClick={() => setConfirmRelease(true)} disabled={release.isPending}>
            <PlayIcon />
            {t('admin.limits.brake.release')}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setConfirm(true)} disabled={engage.isPending}>
            <HandPalmIcon />
            {t('admin.limits.brake.engage')}
          </Button>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{translateError(errorBodyOf(error), t)}</AlertDescription>
        </Alert>
      )}
      <AlertDialog open={confirmRelease} onOpenChange={setConfirmRelease}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin.limits.brake.releaseTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {engaged && engaged.metric !== null
                ? t('admin.limits.brake.releaseBody', {
                    metric: t(`admin.limits.metric.${engaged.metric}`),
                    time: releaseUntil,
                  })
                : t('admin.limits.brake.releaseBodyNothing')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={release.isPending}
              onClick={(e) => {
                e.preventDefault();
                release.mutate();
              }}
            >
              {t('admin.limits.brake.release')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin.limits.brake.engageTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('admin.limits.brake.engageBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={engage.isPending}
              onClick={(e) => {
                e.preventDefault();
                engage.mutate();
              }}
            >
              {t('admin.limits.brake.engage')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Why the brake has no figures to compare, and what follows: no snapshot yet (no token, or the
 * monitor has not run), or runs in a row without a single figure (blind: it cannot engage by
 * itself; the admins are e-mailed after 6). The platform rows' "No data" badge opens this.
 */
function NoFigures({ snapshot }: { snapshot: LimitsSnapshot | null }) {
  const { t, dateTime } = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const hash = useLocation({ select: (l) => l.hash });
  useEffect(() => {
    if (hash === BRAKE_NO_DATA_HASH) ref.current?.scrollIntoView({ block: 'start' });
  }, [hash]);
  const runs = snapshot?.blindRuns ?? 0;
  return (
    <div id={BRAKE_NO_DATA_HASH} ref={ref} className="scroll-mt-4" data-testid="brake-no-data">
      <Alert className={snapshot ? 'border-warning/50 *:[svg]:text-warning' : undefined}>
        <WarningIcon />
        <AlertTitle>{t('admin.limits.brake.blindTitle')}</AlertTitle>
        <AlertDescription>
          <p>
            {snapshot
              ? t('admin.limits.brake.blind', {
                  count: runs,
                  time: dateTime.format(snapshot.noDataSince ?? snapshot.fetchedAt),
                })
              : t('admin.limits.brake.noSnapshot')}
          </p>
          <p>{t('admin.limits.brake.blindEmail')}</p>
        </AlertDescription>
      </Alert>
    </div>
  );
}

/** The brake's figures and the no-figures warning when the monitor has been blind. */
function Snapshot({ view }: { view: BrakeView }) {
  const { snapshot } = view;
  if (!snapshot) return <NoFigures snapshot={null} />;
  return (
    <>
      {(snapshot.blindRuns ?? 0) > 0 && <NoFigures snapshot={snapshot} />}
      <Figures view={view} snapshot={snapshot} />
    </>
  );
}

/**
 * The stored snapshot: each limit's share the brake compares, against its percent (Worker CPU
 * time too on Workers Paid, which has no daily Free limit), the billing cycle it counts over, and
 * the overage at list prices.
 */
function Figures({ view, snapshot }: { view: BrakeView; snapshot: LimitsSnapshot }) {
  const { t, locale, percent, dateTime } = useFormat();
  const cycleLine = useCycleLine();
  const paid = snapshot.plan === 'paid' && snapshot.month !== null;
  const brakeAt = view.setting.percent / 100;
  const metrics = [
    ...LIMIT_METRICS,
    ...(paid && snapshot.shares.workerCpuMs !== undefined ? (['workerCpuMs'] as const) : []),
  ];
  return (
    <div className="flex flex-col gap-2" data-testid="brake-snapshot">
      <p className="text-sm text-muted-foreground">
        {t(paid ? 'admin.limits.brake.snapshotPaid' : 'admin.limits.brake.snapshotFree', {
          time: dateTime.format(snapshot.fetchedAt),
        })}
      </p>
      {paid && snapshot.cycle && (
        <p className="text-sm" data-testid="brake-cycle">
          {cycleLine(snapshot.cycle)}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {metrics.map((m) => {
          const share = snapshot.shares[m] ?? null;
          return (
            <li key={m} className="flex flex-col gap-1" data-metric={m}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{t(`admin.limits.metric.${m}`)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {share === null ? t('admin.limits.brake.unknown') : percent.format(share)}
                </span>
              </div>
              <Progress
                value={Math.min(100, (share ?? 0) * 100)}
                aria-label={share === null ? undefined : percent.format(share)}
                className={share !== null && share >= brakeAt ? '[&>div]:bg-destructive' : ''}
              />
            </li>
          );
        })}
      </ul>
      {paid && snapshot.month && (
        <p className="text-sm tabular-nums">
          {t('admin.limits.brake.todayUsd', {
            usd: formatUsd(snapshot.month.todayUsd, locale),
            month: formatUsd(snapshot.month.overageUsd, locale),
          })}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t('admin.limits.brake.accountWide')}</p>
    </div>
  );
}

/** The share it engages at, the Paid budget and the off switch (with its warning). */
function Setting({
  view,
  save,
}: {
  view: BrakeView;
  save: UseMutationResult<BrakeView, Error, BrakeSetting>;
}) {
  const { t, percent } = useFormat();
  const id = useId();
  const formId = `${id}-form`;
  const [draft, setDraft] = useState<BrakeSetting>(view.setting);
  const [percentText, setPercentText] = useState(String(view.setting.percent));
  const [usdText, setUsdText] = useState(
    view.setting.paid.usdPerDay === null ? '' : String(view.setting.paid.usdPerDay),
  );
  const storedCycle = view.setting.paid.usdPerCycle ?? null;
  const [cycleText, setCycleText] = useState(storedCycle === null ? '' : String(storedCycle));
  const [confirmOff, setConfirmOff] = useState(false);
  const { percentMin, percentMax, usdPerDayMax } = view.bounds;
  const usdPerCycleMax = view.bounds.usdPerCycleMax ?? USD_PER_CYCLE_MAX;
  const pct = Number(percentText);
  const percentValid = Number.isInteger(pct) && pct >= percentMin && pct <= percentMax;
  const usd = usdText.trim() === '' ? null : Number(usdText);
  const usdValid = usd === null || (Number.isFinite(usd) && usd > 0 && usd <= usdPerDayMax);
  const cycleUsd = cycleText.trim() === '' ? null : Number(cycleText);
  const cycleValid =
    cycleUsd === null || (Number.isFinite(cycleUsd) && cycleUsd > 0 && cycleUsd <= usdPerCycleMax);
  const next: BrakeSetting = {
    ...draft,
    percent: percentValid ? pct : draft.percent,
    paid: {
      ...draft.paid,
      usdPerDay: usdValid ? usd : draft.paid.usdPerDay,
      usdPerCycle: cycleValid ? cycleUsd : storedCycle,
    },
  };
  // A setting stored before the per-cycle cap has none: the same as null (no cap).
  const stored: BrakeSetting = {
    ...view.setting,
    paid: { ...view.setting.paid, usdPerCycle: storedCycle },
  };
  const valid = percentValid && usdValid && cycleValid;
  // An invalid field counts as a change, so the footer shows (with Save disabled) and Discard.
  const changed = !valid || JSON.stringify(next) !== JSON.stringify(stored);
  const discard = () => {
    setDraft(view.setting);
    setPercentText(String(view.setting.percent));
    setUsdText(view.setting.paid.usdPerDay === null ? '' : String(view.setting.paid.usdPerDay));
    setCycleText(storedCycle === null ? '' : String(storedCycle));
    save.reset();
  };
  return (
    <>
      <section className="flex flex-col gap-3" aria-labelledby={`${id}-setting`}>
        <div className="flex flex-col gap-1">
          <h3 id={`${id}-setting`} className="text-base font-medium">
            {t('admin.platform.brake.settingTitle')}
          </h3>
          <p className="text-sm text-muted-foreground">{t('admin.platform.brake.settingHint')}</p>
        </div>
        <form
          id={formId}
          className="flex flex-col gap-4 rounded-lg border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) save.mutate(next);
          }}
        >
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`${id}-enabled`}>{t('admin.limits.brake.enabled')}</FieldLabel>
                <FieldDescription>{t('admin.limits.brake.enabledHint')}</FieldDescription>
              </FieldContent>
              <Switch
                id={`${id}-enabled`}
                checked={draft.enabled}
                onCheckedChange={(on) => {
                  if (on) setDraft({ ...draft, enabled: true });
                  else setConfirmOff(true);
                }}
              />
            </Field>
            {!draft.enabled && (
              <Alert variant="destructive">
                <WarningIcon />
                <AlertTitle>{t('admin.limits.brake.offTitle')}</AlertTitle>
                <AlertDescription>{t('admin.limits.brake.offWarning')}</AlertDescription>
              </Alert>
            )}
            <Field data-invalid={!percentValid}>
              <FieldLabel htmlFor={`${id}-percent`}>{t('admin.limits.brake.percent')}</FieldLabel>
              <Input
                id={`${id}-percent`}
                type="number"
                inputMode="numeric"
                min={percentMin}
                max={percentMax}
                step={1}
                className="w-28"
                value={percentText}
                aria-invalid={!percentValid}
                onChange={(e) => setPercentText(e.target.value)}
              />
              <FieldDescription>
                {t('admin.limits.brake.percentHint', {
                  min: percent.format(percentMin / 100),
                  max: percent.format(percentMax / 100),
                  levels: view.alertLevels.map((l) => percent.format(l / 100)).join(', '),
                })}
              </FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`${id}-included`}>
                  {t('admin.limits.brake.paidIncluded')}
                </FieldLabel>
                <FieldDescription>{t('admin.limits.brake.paidIncludedHint')}</FieldDescription>
              </FieldContent>
              <Switch
                id={`${id}-included`}
                checked={draft.paid.includedShare}
                onCheckedChange={(on) =>
                  setDraft({ ...draft, paid: { ...draft.paid, includedShare: on } })
                }
              />
            </Field>
            <Field data-invalid={!usdValid}>
              <FieldLabel htmlFor={`${id}-usd`}>{t('admin.limits.brake.paidUsd')}</FieldLabel>
              <Input
                id={`${id}-usd`}
                type="number"
                inputMode="decimal"
                min={0}
                max={usdPerDayMax}
                step="0.01"
                className="w-36"
                placeholder={t('admin.limits.brake.paidUsdNone')}
                value={usdText}
                aria-invalid={!usdValid}
                onChange={(e) => setUsdText(e.target.value)}
              />
              <FieldDescription>{t('admin.limits.brake.paidUsdHint')}</FieldDescription>
            </Field>
            <Field data-invalid={!cycleValid}>
              <FieldLabel htmlFor={`${id}-usd-cycle`}>
                {t('admin.limits.brake.paidUsdCycle')}
              </FieldLabel>
              <Input
                id={`${id}-usd-cycle`}
                type="number"
                inputMode="decimal"
                min={0}
                max={usdPerCycleMax}
                step="0.01"
                className="w-36"
                placeholder={t('admin.limits.brake.paidUsdNone')}
                value={cycleText}
                aria-invalid={!cycleValid}
                onChange={(e) => setCycleText(e.target.value)}
              />
              <FieldDescription>{t('admin.limits.brake.paidUsdCycleHint')}</FieldDescription>
            </Field>
          </FieldGroup>
          <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('admin.limits.brake.offTitle')}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t('admin.limits.brake.offWarning')}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => setDraft({ ...draft, enabled: false })}
                >
                  {t('admin.limits.brake.turnOff')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </form>
      </section>
      {(changed || save.isPending || save.isSuccess || save.isError) && (
        <SettingsScreenFooter className="justify-between" testId="brake-footer">
          <div className="min-w-0 text-sm">
            {save.isError ? (
              <FieldError>{translateError(errorBodyOf(save.error), t)}</FieldError>
            ) : changed ? (
              <span className="font-medium">{t('admin.platform.brake.unsaved')}</span>
            ) : save.isSuccess ? (
              <p role="status" className="text-muted-foreground">
                {t('admin.platform.brake.saved')}
              </p>
            ) : null}
          </div>
          {(changed || save.isPending) && (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={discard} disabled={save.isPending}>
                {t('admin.platform.brake.discard')}
              </Button>
              <Button type="submit" form={formId} disabled={!changed || !valid || save.isPending}>
                {t('admin.limits.brake.save')}
              </Button>
            </div>
          )}
        </SettingsScreenFooter>
      )}
    </>
  );
}
