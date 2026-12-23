// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowRightIcon,
  BellIcon,
  BroadcastIcon,
  CalculatorIcon,
  CalendarDotsIcon,
  CaretUpIcon,
  CloudIcon,
  EyeSlashIcon,
  FilmStripIcon,
  HandPalmIcon,
  IdentificationCardIcon,
  MicrophoneIcon,
  MonitorPlayIcon,
  ShieldCheckIcon,
  UsersIcon,
  WalletIcon,
} from '@phosphor-icons/react';
import {
  type EstimateSettings,
  estimateMonth,
  estimateWorkers,
  overheads as overheadsFor,
  type WorkersPlan,
} from '@openlive/usage';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  identityQuery,
  overviewQuery,
  type PlatformSettings,
  presetsFor,
  saveSettings,
  settingsQuery,
} from '../../api/admin.ts';
import { errorBodyOf } from '../../api/client.ts';
import { credentialsQuery } from '../../api/onboarding.ts';
import {
  brakeQuery,
  limitsQuery,
  setWorkersPlan,
  WORKERS_PLANS,
  type WorkersPlanSetting,
} from '../../api/status.ts';
import {
  DEFAULT_SCENARIO_DRAFT,
  EstimatePanel,
  type EstimatePanelProps,
  EstimateSummary,
  type ScenarioDraft,
  scenarioOf,
} from '../../components/admin/EstimatePanel.tsx';
import { formatGigabytes } from '../../components/admin/format.ts';
import {
  Av1Fields,
  AccessFields,
  BudgetLimitFields,
  CameraLimitField,
  CycleFields,
  LiveStreamCapField,
  StreamFields,
  useSettingsDraft,
  ViewerBrakeFields,
} from '../../components/admin/SettingsFields.tsx';
import { IdentitySettings } from '../../components/admin/IdentitySettings.tsx';
import { PushSettings } from '../../components/admin/PushSettings.tsx';
import { platformTrail } from '../../components/breadcrumbs.ts';
import { CapabilityFields } from '../../components/capabilities/CapabilityFields.tsx';
import { Page } from '../../components/Page.tsx';
import {
  screenOf,
  SettingsBadge,
  SettingsGroup,
  SettingsLayout,
  SettingsList,
  SettingsRow,
  type SettingsScreen,
  SettingsScreenFooter,
  useSettingsMode,
} from '../../components/settings/index.ts';
import { useCycleDates } from '../../components/status/cycle.ts';
import { translateError } from '../../i18n/errors.ts';
import { useTutorialScreen } from '../../tutorial/context.ts';
import {
  DEFAULT_ADMIN_SETTINGS_SCREEN,
  ADMIN_SETTINGS_SCREENS,
  type SettingsScreenId,
} from './screens.ts';

/**
 * /admin/settings and /admin/settings/<screen>: the platform settings (PLANO 15, 15.1) as a list
 * of screens (components/settings): live quality, cost protection, access, the Workers plan and
 * the monthly estimate. Every screen edits one draft, kept while moving between screens and saved
 * together from the footer (Save / Discard, as the one-page form did); the estimate follows every
 * unsaved edit, as a summary in the footer of the screens that change it and as a screen of its
 * own. Leaving the settings with unsaved changes asks first.
 */
export function AdminSettingsPage() {
  const { t } = useTranslation();
  const params = useParams({ strict: false }) as { screen?: string };
  const screen = screenOf(ADMIN_SETTINGS_SCREENS, params.screen);
  const settings = useQuery(settingsQuery);
  // The tutorial's step points at the monthly limit's cards, on their screen.
  useTutorialScreen('admin-settings', settings.isSuccess && screen === 'budget');
  const trail = platformTrail(t, 'settings');
  if (settings.data) return <SettingsForm initial={settings.data} screen={screen} />;
  return (
    <Page
      title={t('admin.settings.title')}
      description={t('admin.settings.description')}
      breadcrumbs={trail}
    >
      {settings.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{translateError(errorBodyOf(settings.error), t)}</AlertDescription>
        </Alert>
      ) : (
        <Skeleton className="h-64 w-full" />
      )}
    </Page>
  );
}

/** The screens whose settings change the estimate: their footer shows it. */
const ESTIMATE_SCREENS: ReadonlySet<SettingsScreenId> = new Set([
  'streams',
  'av1',
  'voice',
  'budget',
  'cycle',
  'viewers',
  'cloudflare',
]);

/** The settings each screen edits, for its "Unsaved" badge in the list. */
const SCREEN_KEYS: Partial<Record<SettingsScreenId, readonly (keyof PlatformSettings)[]>> = {
  streams: [
    'maxResolution',
    'maxFps',
    'maxBitrateKbps',
    'maxViewersPerStream',
    'maxStreamsPerRoom',
    'maxLiveStreams',
  ],
  av1: ['allowAv1', 'presetCodecs'],
  voice: ['capabilities', 'maxCamerasPerRoom'],
  budget: ['budget', 'quotaMode', 'autoEconomy'],
  cycle: ['cycleResetDay', 'overheads'],
  viewers: ['backgroundPause', 'idleCheck'],
  access: ['signup', 'spaceCreation'],
};

const SETTINGS_LINK = { to: '/admin/settings' } as const;
const STREAMS_LINK = { to: '/admin/settings/$screen', params: { screen: 'streams' } } as const;

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The plan the estimate's Workers note uses: the chosen one, or the detected one on "detect". */
function workersPlanOf(
  setting: WorkersPlanSetting | null,
  detected: 'free' | 'paid' | null,
): WorkersPlan | null {
  if (setting === 'free' || setting === 'paid') return setting;
  return detected;
}

function SettingsForm({
  initial,
  screen,
}: {
  initial: PlatformSettings;
  screen: SettingsScreenId | null;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const formId = useId();
  const limits = useQuery(limitsQuery);
  const brake = useQuery(brakeQuery);
  const overview = useQuery(overviewQuery);
  const credentials = useQuery(credentialsQuery);
  const identity = useQuery(identityQuery);
  const cycleDates = useCycleDates();
  const [saved, setSaved] = useState(initial);
  const savedPlan = limits.data?.plan.setting ?? null;
  const [planDraft, setPlanDraft] = useState<WorkersPlanSetting | null>(null);
  const plan = planDraft ?? savedPlan;
  const [scenario, setScenario] = useState<ScenarioDraft>(DEFAULT_SCENARIO_DRAFT);
  const save = useMutation({
    mutationFn: async (input: { values: PlatformSettings; plan: WorkersPlanSetting | null }) => {
      const next = await saveSettings(input.values);
      if (input.plan !== null && input.plan !== savedPlan) await setWorkersPlan(input.plan);
      return next;
    },
    onSuccess: (next) => {
      setSaved(next);
      form.reset(next);
      setPlanDraft(null);
    },
  });
  const form = useSettingsDraft(saved, () => save.reset());
  const { draft, set, values, invalid, hasErrors, ceiling, limitGB } = form;
  const planDirty = planDraft !== null && planDraft !== savedPlan;
  const dirty = form.dirty || planDirty;
  const discard = () => {
    form.reset(saved);
    setPlanDraft(null);
    save.reset();
  };
  // Platform, above the list (the list's own title is the last crumb).
  const trail = platformTrail(t, 'settings').slice(0, -1);
  const leave = useBlocker({
    shouldBlockFn: ({ next }) => dirty && !next.pathname.startsWith('/admin/settings'),
    enableBeforeUnload: dirty,
    withResolver: true,
  });

  // The estimate reads the form as it is now; an invalid field counts at its saved value.
  const presets = presetsFor(values.maxResolution, values.maxFps);
  const estimateSettings: EstimateSettings = {
    presets,
    maxBitrateKbps: ceiling.bitrateMbps * 1000,
    maxViewersPerStream: ceiling.slots,
    maxStreamsPerRoom: invalid.maxStreamsPerRoom
      ? saved.maxStreamsPerRoom
      : values.maxStreamsPerRoom,
    maxCamerasPerRoom: invalid.maxCamerasPerRoom
      ? saved.maxCamerasPerRoom
      : values.maxCamerasPerRoom,
    allowAv1: values.allowAv1,
    presetCodecs: values.presetCodecs,
    capabilities: values.capabilities,
    overheads: overheadsFor(values.overheads),
    limitGB,
    autoEconomy: values.autoEconomy,
  };
  const estimate = estimateMonth(estimateSettings, scenarioOf(scenario));
  const workersPlan = workersPlanOf(plan, limits.data?.plan.detected ?? null);
  const panel: EstimatePanelProps = {
    estimate,
    workers: workersPlan ? estimateWorkers(estimate.applied, workersPlan) : null,
    draft: scenario,
    onChange: setScenario,
    presets,
    av1: values.allowAv1,
  };
  const fields = { draft, set, invalid };
  const setCapabilities = (next: PlatformSettings['capabilities']) => set('capabilities', next);
  const edited = (id: SettingsScreenId) =>
    id === 'cloudflare'
      ? planDirty
      : (SCREEN_KEYS[id] ?? []).some((key) => !sameValue(values[key], saved[key]));

  /** A screen's fields in the shared form, then its footer. */
  const formScreen = (id: SettingsScreenId, body: ReactNode, tour?: string): SettingsScreen => ({
    title: t(`admin.settings.screens.${id}.title`),
    description: t(`admin.settings.screens.${id}.description`),
    render: () => (
      <>
        <form
          id={formId}
          className="flex flex-col gap-6"
          data-testid={`section-${id}`}
          data-tour={tour}
          onSubmit={(event) => {
            event.preventDefault();
            if (!hasErrors) save.mutate({ values, plan });
          }}
        >
          <FieldGroup>{body}</FieldGroup>
        </form>
        <Footer
          formId={formId}
          dirty={dirty}
          hasErrors={hasErrors}
          saving={save.isPending}
          saved={save.isSuccess}
          error={save.isError ? translateError(errorBodyOf(save.error), t) : null}
          onDiscard={discard}
          panel={ESTIMATE_SCREENS.has(id) ? panel : null}
        />
      </>
    ),
  });

  const screens: Record<SettingsScreenId, SettingsScreen> = {
    streams: formScreen(
      'streams',
      <>
        <StreamFields {...fields} />
        <LiveStreamCapField {...fields} live={overview.data?.liveStreams} />
      </>,
    ),
    av1: formScreen('av1', <Av1Fields draft={draft} set={set} />),
    voice: formScreen(
      'voice',
      <>
        <CapabilityFields value={draft.capabilities} onChange={setCapabilities} allowList />
        <CameraLimitField {...fields} />
      </>,
      'admin-settings-capabilities',
    ),
    budget: formScreen(
      'budget',
      <>
        <BudgetScope />
        <BudgetLimitFields {...fields} ceiling={ceiling} intro={false} />
      </>,
    ),
    cycle: formScreen('cycle', <CycleFields {...fields} cycle={overview.data?.cycle} />),
    viewers: formScreen('viewers', <ViewerBrakeFields draft={draft} set={set} />),
    access: formScreen('access', <AccessFields draft={draft} set={set} />),
    // Saved by its own buttons, like the notifications below.
    identity: {
      title: t('admin.settings.screens.identity.title'),
      description: t('admin.settings.screens.identity.description'),
      render: () => <IdentitySettings />,
    },
    // Saved by its own button: a key is stored at once, never part of the draft.
    notifications: {
      title: t('admin.settings.screens.notifications.title'),
      description: t('admin.settings.screens.notifications.description'),
      render: () => <PushSettings />,
    },
    cloudflare: formScreen(
      'cloudflare',
      <WorkersPlanField
        value={plan}
        detected={limits.data?.plan.detected ?? null}
        error={limits.isError ? translateError(errorBodyOf(limits.error), t) : null}
        onChange={setPlanDraft}
      />,
    ),
    estimate: {
      title: t('admin.settings.screens.estimate.title'),
      description: t('admin.settings.screens.estimate.description'),
      render: () => (
        <>
          <EstimatePanel {...panel} heading={false} />
          <Footer
            formId={formId}
            dirty={dirty}
            hasErrors={hasErrors}
            saving={save.isPending}
            saved={save.isSuccess}
            error={save.isError ? translateError(errorBodyOf(save.error), t) : null}
            onDiscard={discard}
            panel={null}
            // No form on this screen: Save submits the draft itself.
            onSave={() => {
              if (!hasErrors) save.mutate({ values, plan });
            }}
          />
        </>
      ),
    },
  };

  // The live-stream cap as drafted; once saved and set, the overview's count against it.
  const live = overview.data?.liveStreams;
  const liveStreamsValue =
    values.maxLiveStreams === null
      ? t('admin.platform.value.unlimited')
      : live && live.limit === values.maxLiveStreams && live.count !== null
        ? t('admin.platform.value.liveStreams', {
            live: new Intl.NumberFormat(locale).format(live.count),
            limit: new Intl.NumberFormat(locale).format(live.limit),
          })
        : invalid.maxLiveStreams
          ? undefined
          : t('admin.platform.value.liveCap', { count: values.maxLiveStreams });
  const viewerBrakesOn = [values.backgroundPause, values.idleCheck].filter(Boolean).length;
  const brakeState = brake.data
    ? brake.data.state.engaged
      ? { tone: 'danger', text: t('admin.limits.brake.state.engaged') }
      : !brake.data.setting.enabled
        ? { tone: 'warning', text: t('admin.limits.brake.state.off') }
        : brake.data.state.releasedUntil !== null
          ? { tone: 'warning', text: t('admin.limits.brake.state.released') }
          : { tone: 'ok', text: t('admin.limits.brake.state.armed') }
    : null;

  const list = (current: SettingsScreenId | null) => {
    // Each screen's row target, current mark, test id and unsaved badge (no literals in the JSX).
    const rows = Object.fromEntries(
      ADMIN_SETTINGS_SCREENS.map((id) => [
        id,
        {
          link: { to: '/admin/settings/$screen', params: { screen: id } } as const,
          current: current === id,
          testId: `row-${id}`,
          ...(edited(id)
            ? {
                badge: (
                  <SettingsBadge tone="warning">{t('admin.platform.value.edited')}</SettingsBadge>
                ),
              }
            : {}),
        },
      ]),
    ) as Record<
      SettingsScreenId,
      {
        link: { to: '/admin/settings/$screen'; params: { screen: SettingsScreenId } };
        current: boolean;
        testId: string;
        badge?: ReactNode;
      }
    >;
    return (
      <SettingsList label={t('admin.settings.listLabel')}>
        <SettingsGroup label={t('admin.settings.groups.instance')}>
          <SettingsRow
            icon={<IdentificationCardIcon />}
            {...rows.identity}
            value={identity.data && (identity.data.name ?? window.location.host)}
          >
            {t('admin.settings.screens.identity.title')}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup label={t('admin.settings.groups.quality')}>
          <SettingsRow
            icon={<MonitorPlayIcon />}
            {...rows.streams}
            value={t('admin.settings.values.quality', {
              resolution: values.maxResolution,
              fps: values.maxFps,
              mbps: draft.maxBitrateMbps,
            })}
          >
            {t('admin.settings.screens.streams.title')}
          </SettingsRow>
          <SettingsRow
            icon={<FilmStripIcon />}
            {...rows.av1}
            value={t(values.allowAv1 ? 'admin.platform.value.on' : 'admin.platform.value.off')}
          >
            {t('admin.settings.screens.av1.title')}
          </SettingsRow>
          <SettingsRow
            icon={<MicrophoneIcon />}
            {...rows.voice}
            value={t('admin.settings.values.cameras', { count: values.maxCamerasPerRoom })}
          >
            {t('admin.settings.screens.voice.title')}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup label={t('admin.settings.groups.protection')}>
          <SettingsRow
            icon={<WalletIcon />}
            {...rows.budget}
            value={
              limitGB === null
                ? t('admin.platform.value.unlimited')
                : formatGigabytes(limitGB, locale, 0)
            }
          >
            {t('admin.settings.screens.budget.title')}
          </SettingsRow>
          <SettingsRow
            icon={<CalendarDotsIcon />}
            {...rows.cycle}
            value={
              overview.data?.cycle?.source === 'detected'
                ? t('admin.settings.values.cycleDates', cycleDates(overview.data.cycle))
                : t('admin.settings.values.cycleDay', { day: draft.cycleResetDay })
            }
          >
            {t('admin.settings.screens.cycle.title')}
          </SettingsRow>
          <SettingsRow
            icon={<EyeSlashIcon />}
            {...rows.viewers}
            value={t('admin.platform.value.brakesOn', { on: viewerBrakesOn, total: 2 })}
          >
            {t('admin.settings.screens.viewers.title')}
          </SettingsRow>
          <SettingsRow
            icon={<BroadcastIcon />}
            link={STREAMS_LINK}
            testId="row-live-streams"
            value={liveStreamsValue}
          >
            {t('admin.platform.rows.liveStreams')}
          </SettingsRow>
          <SettingsRow
            icon={<HandPalmIcon />}
            link={{ to: '/admin/$screen', params: { screen: 'limits-brake' } }}
            testId="row-limits-brake"
            badge={
              brakeState && (
                <SettingsBadge tone={brakeState.tone as 'ok' | 'warning' | 'danger'}>
                  {brakeState.text}
                </SettingsBadge>
              )
            }
          >
            {t('admin.settings.rows.limitsBrake')}
          </SettingsRow>
          <SettingsRow
            icon={<ShieldCheckIcon />}
            link={{ to: '/admin/$screen', params: { screen: 'how-it-works' } }}
            testId="row-how-it-works"
          >
            {t('admin.settings.rows.howItWorks')}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup label={t('admin.settings.groups.access')}>
          <SettingsRow
            icon={<UsersIcon />}
            {...rows.access}
            value={t(
              values.signup === 'invite_only'
                ? 'admin.settings.values.inviteOnly'
                : 'admin.settings.values.open',
            )}
          >
            {t('admin.settings.screens.access.title')}
          </SettingsRow>
          <SettingsRow
            icon={<BellIcon />}
            {...rows.notifications}
            value={
              credentials.data &&
              t(
                credentials.data.items.push === 'none'
                  ? 'admin.platform.value.off'
                  : 'admin.platform.value.on',
              )
            }
          >
            {t('admin.settings.screens.notifications.title')}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup label={t('admin.settings.groups.cloudflare')}>
          <SettingsRow
            icon={<CloudIcon />}
            {...rows.cloudflare}
            value={plan === null ? undefined : t(`admin.limits.plan.option.${plan}`)}
          >
            {t('admin.settings.screens.cloudflare.title')}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup label={t('admin.settings.groups.estimate')}>
          <SettingsRow
            icon={<CalculatorIcon />}
            {...rows.estimate}
            value={t('admin.settings.values.perMonth', {
              value: formatGigabytes(estimate.totalGB, locale, 0),
            })}
          >
            {t('admin.settings.screens.estimate.title')}
          </SettingsRow>
        </SettingsGroup>
      </SettingsList>
    );
  };

  return (
    <>
      <SettingsLayout<SettingsScreenId>
        title={t('admin.settings.title')}
        description={t('admin.settings.description')}
        trail={trail}
        listLink={SETTINGS_LINK}
        screen={screen}
        defaultScreen={DEFAULT_ADMIN_SETTINGS_SCREEN}
        screens={screens}
        list={list}
      />
      <AlertDialog
        open={leave.status === 'blocked'}
        onOpenChange={(open) => !open && leave.reset?.()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin.settings.leaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('admin.settings.leaveBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => leave.reset?.()}>
              {t('admin.settings.stay')}
            </AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => leave.proceed?.()}>
              {t('admin.settings.leave')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * The screen's footer: unsaved changes with Save and Discard (or how the last save went), and on
 * the screens that change it the estimate's summary, which opens the full estimate in a sheet
 * (from the bottom below 1024 px, from the side beside the list).
 */
function Footer({
  formId,
  dirty,
  hasErrors,
  saving,
  saved,
  error,
  onDiscard,
  onSave,
  panel,
}: {
  formId: string;
  dirty: boolean;
  hasErrors: boolean;
  saving: boolean;
  saved: boolean;
  error: string | null;
  onDiscard: () => void;
  /** Without a form on the screen: what Save does. */
  onSave?: () => void;
  panel: EstimatePanelProps | null;
}) {
  const { t } = useTranslation();
  const split = useSettingsMode() === 'split';
  const status = dirty || saving || saved || error !== null;
  if (!status && !panel) return null;
  return (
    <SettingsScreenFooter
      className="flex-col flex-nowrap items-stretch gap-3"
      testId="settings-dock"
    >
      {status && (
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          data-testid="unsaved-bar"
        >
          <div className="min-w-0 text-sm">
            {error !== null ? (
              <FieldError>{error}</FieldError>
            ) : dirty ? (
              <span className="font-medium">{t('admin.settings.unsaved')}</span>
            ) : saved ? (
              <p role="status" className="text-muted-foreground">
                {t('admin.settings.saved')}
              </p>
            ) : null}
          </div>
          {(dirty || saving) && (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={onDiscard} disabled={saving}>
                {t('admin.settings.discard')}
              </Button>
              {onSave ? (
                <Button type="button" onClick={onSave} disabled={saving || hasErrors}>
                  {saving ? t('admin.settings.saving') : t('admin.settings.save')}
                </Button>
              ) : (
                <Button type="submit" form={formId} disabled={saving || hasErrors}>
                  {saving ? t('admin.settings.saving') : t('admin.settings.save')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {panel && (
        <Sheet>
          <SheetTrigger asChild>
            <button
              type="button"
              className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-1 text-left hover:bg-muted/50"
              data-testid="estimate-bar"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="eyebrow text-muted-foreground">{t('admin.estimate.title')}</span>
                <EstimateSummary estimate={panel.estimate} />
              </span>
              <span className="flex shrink-0 items-center gap-1 text-sm font-medium">
                {t('admin.estimate.open')}
                <CaretUpIcon className={split ? 'rotate-90' : undefined} />
              </span>
            </button>
          </SheetTrigger>
          <SheetContent
            side={split ? 'right' : 'bottom'}
            className={
              split
                ? 'w-full overflow-y-auto sm:max-w-md'
                : 'max-h-[85dvh] overflow-y-auto rounded-t-xl'
            }
          >
            <SheetHeader className="sr-only">
              <SheetTitle>{t('admin.estimate.title')}</SheetTitle>
              <SheetDescription>{t('admin.estimate.intro')}</SheetDescription>
            </SheetHeader>
            <div className="px-4 pt-4 pb-6 [&_h2]:pr-8">
              <EstimatePanel {...panel} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </SettingsScreenFooter>
  );
}

/**
 * What the monthly limit covers, in one line, against the limits brake: Realtime bandwidth, billed
 * per GB, which Cloudflare's spend caps do not cover; the USD caps for Workers and Durable Objects
 * are the brake's (docs/adr/0054).
 */
function BudgetScope() {
  const { t } = useTranslation();
  return (
    <p className="text-sm text-pretty text-muted-foreground" data-testid="budget-scope">
      {t('admin.settings.budgetScope')}{' '}
      <Link
        to="/admin/$screen"
        params={{ screen: 'limits-brake' }}
        className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline [&>svg]:size-3.5"
      >
        {t('admin.settings.budgetScopeLink')}
        <ArrowRightIcon aria-hidden />
      </Link>
    </p>
  );
}

/** The Workers plan (docs/adr/0044): the limits screen's setting, saved with the rest. */
function WorkersPlanField({
  value,
  detected,
  error,
  onChange,
}: {
  value: WorkersPlanSetting | null;
  detected: 'free' | 'paid' | null;
  error: string | null;
  onChange: (plan: WorkersPlanSetting) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <Field>
      <FieldContent>
        <FieldLabel htmlFor={`${id}-plan`}>{t('admin.limits.plan.choose')}</FieldLabel>
        <FieldDescription>
          {value === 'detect'
            ? detected
              ? t('admin.settings.workersPlan.detected', {
                  plan: t(`admin.limits.plan.${detected}`),
                })
              : t('admin.settings.workersPlan.notDetected')
            : t('admin.settings.workersPlan.description')}
        </FieldDescription>
      </FieldContent>
      {error !== null ? (
        <FieldError>{error}</FieldError>
      ) : value === null ? (
        <Skeleton className="h-9 w-full sm:max-w-72" />
      ) : (
        <Select
          value={value}
          onValueChange={(next) => {
            const plan = WORKERS_PLANS.find((p) => p === next);
            if (plan) onChange(plan);
          }}
        >
          <SelectTrigger id={`${id}-plan`} className="w-full sm:max-w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {WORKERS_PLANS.map((p) => (
              <SelectItem key={p} value={p}>
                {t(`admin.limits.plan.option.${p}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}
