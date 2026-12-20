// SPDX-License-Identifier: AGPL-3.0-only
import {
  BroadcastIcon,
  ChartBarIcon,
  ChartPieSliceIcon,
  CloudIcon,
  CreditCardIcon,
  EyeSlashIcon,
  GaugeIcon,
  HandPalmIcon,
  LightningSlashIcon,
  ProhibitIcon,
  PulseIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SquaresFourIcon,
  UserListIcon,
  UserMinusIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { overviewQuery } from '../../api/admin.ts';
import { errorBodyOf } from '../../api/client.ts';
import { onboardingQuery } from '../../api/onboarding.ts';
import {
  BreakerPanel,
  CLOUDFLARE_BILLING_URL,
  HowItWorks,
} from '../../components/admin/platform/CostProtection.tsx';
import {
  type PlatformState,
  usePlatformState,
} from '../../components/admin/platform/protection.tsx';
import { SetupReminder } from '../../components/admin/platform/SetupReminder.tsx';
import { SpacesPanel } from '../../components/admin/platform/SpacesPanel.tsx';
import { UsageSummary } from '../../components/admin/platform/UsageSummary.tsx';
import {
  screenOf,
  type SettingsScreen,
  SettingsGroup,
  SettingsLayout,
  SettingsList,
  SettingsRow,
} from '../../components/settings/index.ts';
import { AdminStatus } from '../../components/status/AdminStatus.tsx';
import { CloudflareLimits } from '../../components/status/CloudflareLimits.tsx';
import { LimitsBrake } from '../../components/status/LimitsBrake.tsx';
import { translateError } from '../../i18n/errors.ts';
import { DEFAULT_PLATFORM_SCREEN, PLATFORM_SCREENS, type PlatformScreen } from './screens.ts';

const screenLink = (screen: PlatformScreen) =>
  ({ to: '/admin/$screen', params: { screen } }) as const;
const settingsLink = (screen: string) =>
  ({ to: '/admin/settings/$screen', params: { screen } }) as const;
const NO_SPACE_SEARCH = { filter: 'no_space' } as const;
const PLATFORM_LINK = { to: '/admin' } as const;

/**
 * /admin and /admin/<screen>: the platform page (PLANO 6.4.3, 15). A list of rows in groups (this
 * cycle's usage, the cost protection layers with their state now, the Cloudflare limits, status,
 * spaces, accounts, setup, the settings), each opening its screen; master-detail from 1024 px
 * (components/settings). Until the setup wizard is completed or skipped, it opens the wizard
 * (PLANO 15.1).
 */
export function AdminPlatformPage() {
  const { t } = useTranslation();
  const params = useParams({ strict: false }) as { screen?: string };
  const screen = screenOf(PLATFORM_SCREENS, params.screen);
  const onboarding = useQuery(onboardingQuery);
  const overview = useQuery(overviewQuery);
  const state = usePlatformState();
  const setup = onboarding.data;
  if (setup && setup.completedAt === null && setup.skippedAt === null) {
    return <Navigate to="/admin/setup" replace />;
  }
  const overviewBody = (render: (data: NonNullable<typeof overview.data>) => ReactNode) =>
    overview.isError ? (
      <Alert variant="destructive">
        <AlertDescription>{translateError(errorBodyOf(overview.error), t)}</AlertDescription>
      </Alert>
    ) : overview.data ? (
      render(overview.data)
    ) : (
      <Skeleton className="h-24 w-full" />
    );
  const screens: Record<PlatformScreen, SettingsScreen> = {
    usage: {
      title: t('admin.platform.screens.usage.title'),
      description: t('admin.platform.screens.usage.description'),
      render: () => overviewBody((data) => <UsageSummary data={data} />),
    },
    'how-it-works': {
      title: t('admin.platform.screens.howItWorks.title'),
      description: t('admin.platform.screens.howItWorks.description'),
      render: () => <HowItWorks state={state} />,
    },
    breaker: {
      title: t('admin.platform.screens.breaker.title'),
      description: t('admin.platform.screens.breaker.description'),
      render: () => <BreakerPanel state={state} />,
    },
    'limits-brake': {
      title: t('admin.limits.brake.title'),
      description: t('admin.limits.brake.intro'),
      render: () => <LimitsBrake />,
    },
    limits: {
      title: t('admin.platform.screens.limits.title'),
      description: t('admin.platform.screens.limits.description'),
      render: () => <CloudflareLimits />,
    },
    status: {
      title: t('admin.platform.screens.status.title'),
      description: t('admin.platform.screens.status.description'),
      render: () => <AdminStatus />,
    },
    spaces: {
      title: t('admin.platform.screens.spaces.title'),
      description: t('admin.platform.screens.spaces.description'),
      render: () => overviewBody((data) => <SpacesPanel spaces={data.spaces} />),
    },
  };
  return (
    <SettingsLayout<PlatformScreen>
      title={t('admin.overview.title')}
      description={t('admin.platform.description')}
      listLink={PLATFORM_LINK}
      screen={screen}
      defaultScreen={DEFAULT_PLATFORM_SCREEN}
      screens={screens}
      list={(current) => (
        <PlatformList
          current={current}
          state={state}
          header={setup && setup.completedAt === null && <SetupReminder onboarding={setup} />}
        />
      )}
    />
  );
}

function PlatformList({
  current,
  state,
  header,
}: {
  current: PlatformScreen | null;
  state: PlatformState;
  header: ReactNode;
}) {
  const { t } = useTranslation();
  // Each screen's row target, current mark and test id (built here: no literals in the JSX).
  const rows = Object.fromEntries(
    PLATFORM_SCREENS.map((screen) => [
      screen,
      { link: screenLink(screen), current: current === screen, testId: `row-${screen}` },
    ]),
  ) as Record<
    PlatformScreen,
    { link: ReturnType<typeof screenLink>; current: boolean; testId: string }
  >;
  return (
    <SettingsList label={t('admin.platform.label')} header={header || undefined}>
      <SettingsGroup label={t('admin.platform.groups.usage')}>
        <SettingsRow
          icon={<ChartBarIcon />}
          {...rows['usage']}
          value={state.usage.value}
          hint={state.usage.hint}
        >
          {t('admin.platform.rows.usage')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.protection')} testId="group-protection">
        <SettingsRow
          icon={<ShieldCheckIcon />}
          {...rows['how-it-works']}
          hint={t('admin.platform.rows.howItWorksHint')}
        >
          {t('admin.platform.rows.howItWorks')}
        </SettingsRow>
        <SettingsRow
          icon={<UsersThreeIcon />}
          link={settingsLink('streams')}
          testId="row-viewer-ceiling"
          value={state.viewerCeiling.value}
          hint={t('admin.platform.rows.viewerCeilingHint')}
        >
          {t('admin.platform.rows.viewerCeiling')}
        </SettingsRow>
        <SettingsRow
          icon={<BroadcastIcon />}
          link={settingsLink('streams')}
          testId="row-live-streams"
          value={state.liveStreams.value}
          badge={state.liveStreams.badge}
          hint={t('admin.platform.rows.liveStreamsHint')}
        >
          {t('admin.platform.rows.liveStreams')}
        </SettingsRow>
        <SettingsRow
          icon={<EyeSlashIcon />}
          link={settingsLink('viewers')}
          testId="row-viewer-brakes"
          value={state.viewerBrakes.value}
          badge={state.viewerBrakes.badge}
          hint={t('admin.platform.rows.viewerBrakesHint')}
        >
          {t('admin.platform.rows.viewerBrakes')}
        </SettingsRow>
        <SettingsRow
          icon={<GaugeIcon />}
          link={settingsLink('budget')}
          testId="row-budget"
          value={state.budget.value}
          badge={state.budget.badge}
          hint={t('admin.platform.rows.budgetHint')}
        >
          {t('admin.platform.rows.budget')}
        </SettingsRow>
        <SettingsRow
          icon={<ProhibitIcon />}
          link={settingsLink('budget')}
          testId="row-at-limit"
          value={state.atLimit.value}
          badge={state.atLimit.badge}
          hint={state.atLimit.hint ?? t('admin.platform.rows.atLimitHint')}
        >
          {t('admin.platform.rows.atLimit')}
        </SettingsRow>
        <SettingsRow
          icon={<LightningSlashIcon />}
          {...rows['breaker']}
          value={state.breaker.value}
          badge={state.breaker.badge}
          hint={t('admin.platform.rows.breakerHint')}
        >
          {t('admin.platform.rows.breaker')}
        </SettingsRow>
        <SettingsRow
          icon={<HandPalmIcon />}
          {...rows['limits-brake']}
          {...(state.limitsBrake.hash
            ? { link: { ...rows['limits-brake'].link, hash: state.limitsBrake.hash } }
            : {})}
          value={state.limitsBrake.value}
          badge={state.limitsBrake.badge}
          hint={state.limitsBrake.hint ?? t('admin.platform.rows.limitsBrakeHint')}
        >
          {t('admin.platform.rows.limitsBrake')}
        </SettingsRow>
        <SettingsRow
          icon={<CloudIcon />}
          link={settingsLink('cloudflare')}
          testId="row-workers-plan"
          value={state.workersPlan.value}
          badge={state.workersPlan.badge}
          hint={state.workersPlan.hint}
        >
          {t('admin.platform.rows.workersPlan')}
        </SettingsRow>
        <SettingsRow
          icon={<CreditCardIcon />}
          href={CLOUDFLARE_BILLING_URL}
          newTab
          testId="row-spend"
          hint={t('admin.platform.rows.spendHint')}
        >
          {t('admin.platform.rows.spend')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.cloudflare')}>
        <SettingsRow
          icon={<ChartPieSliceIcon />}
          {...rows['limits']}
          value={state.limits.value}
          badge={state.limits.badge}
          hint={t('admin.platform.rows.limitsHint')}
        >
          {t('admin.platform.rows.limits')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.status')}>
        <SettingsRow
          icon={<PulseIcon />}
          {...rows['status']}
          hint={t('admin.platform.rows.statusHint')}
        >
          {t('admin.platform.rows.status')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.spaces')}>
        <SettingsRow
          icon={<SquaresFourIcon />}
          {...rows['spaces']}
          value={state.spaces.value}
          badge={state.spaces.badge}
          hint={t('admin.platform.rows.spacesHint')}
        >
          {t('admin.platform.rows.spaces')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.accounts')}>
        <SettingsRow
          icon={<UserListIcon />}
          link={{ to: '/admin/users' }}
          testId="row-users"
          hint={t('admin.platform.rows.usersHint')}
        >
          {t('admin.platform.rows.users')}
        </SettingsRow>
        <SettingsRow
          icon={<UserMinusIcon />}
          link={{ to: '/admin/users', search: NO_SPACE_SEARCH }}
          testId="row-unattached"
          hint={t('admin.platform.rows.unattachedHint')}
        >
          {t('admin.platform.rows.unattached')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.setup')}>
        <SettingsRow
          icon={<RocketLaunchIcon />}
          link={{ to: '/admin/setup' }}
          testId="row-setup"
          value={state.setup.value}
          badge={state.setup.badge}
          hint={t('admin.platform.rows.setupHint')}
        >
          {t('admin.platform.rows.setup')}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup label={t('admin.platform.groups.settings')}>
        <SettingsRow
          icon={<SlidersHorizontalIcon />}
          link={{ to: '/admin/settings' }}
          testId="row-settings"
          hint={t('admin.platform.rows.settingsHint')}
        >
          {t('admin.platform.rows.settings')}
        </SettingsRow>
      </SettingsGroup>
    </SettingsList>
  );
}
