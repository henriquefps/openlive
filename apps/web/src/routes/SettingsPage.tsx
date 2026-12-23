// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowCounterClockwiseIcon,
  BellIcon,
  CursorClickIcon,
  DesktopIcon,
  DeviceMobileIcon,
  DownloadSimpleIcon,
  LockKeyIcon,
  MicrophoneIcon,
  PaletteIcon,
  SignOutIcon,
  SquaresFourIcon,
  TranslateIcon,
  UserCircleIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { type ReactNode, useId, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { devicesQuery } from '../api/devices.ts';
import { logout, meQuery } from '../api/auth.ts';
import { DevicesSettings } from '../components/DevicesCard.tsx';
import { LanguageSelect } from '../components/LanguageSelect.tsx';
import { MobileAppSettings } from '../components/MobileAppCard.tsx';
import { ProfileSettings } from '../components/ProfileCard.tsx';
import { SessionsSettings } from '../components/SessionsCard.tsx';
import {
  type SettingsScreen,
  screenOf,
  SettingsGroup,
  SettingsLayout,
  SettingsList,
  SettingsRow,
} from '../components/settings/index.ts';
import { PaletteSwatch, THEME_ICONS } from '../components/ThemeMenu.tsx';
import { noticeSettings } from '../notices/settings.ts';
import { NotificationSettings } from '../notices/NotificationSettingsCard.tsx';
import { InstallSettings } from '../push/InstallApp.tsx';
import { PointerSettings } from '../pointer/PointerSettingsCard.tsx';
import {
  isPalette,
  isTheme,
  PALETTES,
  setPalette,
  setTheme,
  THEMES,
  usePalette,
  useTheme,
} from '../theme/theme.ts';
import { replayTutorials, tutorialQuery } from '../tutorial/state.ts';
import { VoiceSettings } from '../voice/VoiceSettingsCard.tsx';
import {
  DEFAULT_SETTINGS_SCREEN,
  SETTINGS_SCREENS,
  type SettingsScreenId,
} from './settings-screens.ts';

// /settings and /settings/<screen> (settings-screens.ts): a short list of rows in groups, each
// opening its own screen; below 1024 px a page per screen, from 1024 px list and screen side by
// side (components/settings). Every setting saves as it did on the one-page settings: at once,
// except the display name and a new photo, which have their own Save.

/** The list's own URL, and each screen's. */
const LIST = { to: '/settings' } as const;
const screenLink = (screen: SettingsScreenId) =>
  ({ to: '/settings/$screen', params: { screen } }) as const;

/** The helper's download page, the last row of Devices and apps. */
const DOWNLOAD = { to: '/download' } as const;

const ICONS: Record<SettingsScreenId, ReactNode> = {
  profile: <UserCircleIcon />,
  sessions: <LockKeyIcon />,
  language: <TranslateIcon />,
  appearance: <PaletteIcon />,
  pointer: <CursorClickIcon />,
  voice: <MicrophoneIcon />,
  notifications: <BellIcon />,
  devices: <DesktopIcon />,
  'mobile-app': <DeviceMobileIcon />,
  'web-app': <SquaresFourIcon />,
};

function screensOf(t: TFunction): Record<SettingsScreenId, SettingsScreen> {
  return {
    profile: {
      title: t('settings.profile.title'),
      description: t('settings.profile.description'),
      render: () => <ProfileSettings />,
    },
    sessions: {
      title: t('settings.sessions.title'),
      description: t('settings.sessions.screen'),
      render: () => <SessionsSettings />,
    },
    language: {
      title: t('language.label'),
      description: t('settings.language.screen'),
      render: () => <LanguageSettings />,
    },
    appearance: {
      title: t('settings.appearance.title'),
      description: t('settings.appearance.description'),
      render: () => <AppearanceSettings />,
    },
    pointer: {
      title: t('pointer.settings.title'),
      description: t('pointer.settings.description'),
      render: () => <PointerSettings />,
    },
    voice: {
      title: t('voice.settings.title'),
      description: t('voice.settings.description'),
      render: () => <VoiceSettings />,
    },
    notifications: {
      title: t('notices.settings.title'),
      description: t('notices.settings.description'),
      render: () => <NotificationSettings />,
    },
    devices: {
      title: t('settings.devices.title'),
      description: t('settings.devices.description'),
      render: () => <DevicesSettings />,
    },
    'mobile-app': {
      title: t('settings.mobileApp.title'),
      description: t('settings.mobileApp.description'),
      render: () => <MobileAppSettings />,
    },
    'web-app': {
      title: t('install.title'),
      description: t('install.description'),
      render: () => <InstallSettings />,
    },
  };
}

export function SettingsPage() {
  const { t } = useTranslation();
  const params = useParams({ strict: false });
  const screen = screenOf(SETTINGS_SCREENS, params.screen);
  return (
    <SettingsLayout<SettingsScreenId>
      title={t('settings.title')}
      description={t('settings.intro')}
      listLink={LIST}
      screen={screen}
      defaultScreen={DEFAULT_SETTINGS_SCREEN}
      screens={screensOf(t)}
      list={(current) => <PersonalSettingsList current={current} />}
    />
  );
}

/** The rows of /settings, in groups; `current` is the screen shown next to the list. */
function PersonalSettingsList({ current }: { current: SettingsScreenId | null }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const me = useQuery(meQuery);
  const devices = useQuery(devicesQuery);
  const theme = useTheme();
  const notices = useSyncExternalStore(noticeSettings.subscribe, noticeSettings.get);
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: () => navigate({ to: '/' }),
  });
  const deviceCount = devices.data?.devices.length;

  const titles = screensOf(t);
  const row = (id: SettingsScreenId, value?: ReactNode) => (
    <SettingsRow
      key={id}
      icon={ICONS[id]}
      link={screenLink(id)}
      current={current === id}
      value={value}
      testId={`settings-row-${id}`}
    >
      {titles[id].title}
    </SettingsRow>
  );
  const language = i18n.resolvedLanguage;
  // Built outside the JSX: the screen ids are not text.
  const rows: Record<SettingsScreenId, ReactNode> = {
    profile: row('profile', me.data?.user.displayName),
    sessions: row('sessions'),
    language: row('language', language ? t(`language.${language}`, '') : undefined),
    appearance: row('appearance', t(`theme.${theme}`)),
    pointer: row('pointer'),
    voice: row('voice'),
    notifications: row('notifications', notices.muted ? t('settings.values.muted') : undefined),
    devices: row(
      'devices',
      deviceCount ? t('settings.values.devices', { count: deviceCount }) : undefined,
    ),
    'mobile-app': row('mobile-app'),
    'web-app': row('web-app'),
  };

  return (
    <SettingsList label={t('settings.list.label')}>
      <SettingsGroup label={t('settings.groups.account')}>
        {rows.profile}
        {rows.sessions}
      </SettingsGroup>
      <SettingsGroup label={t('settings.groups.preferences')}>
        {rows.language}
        {rows.appearance}
        {rows.pointer}
      </SettingsGroup>
      <SettingsGroup label={t('settings.groups.voice')}>
        {rows.voice}
        {rows.notifications}
      </SettingsGroup>
      <SettingsGroup label={t('settings.groups.devices')}>
        {rows.devices}
        {rows['mobile-app']}
        {rows['web-app']}
        <SettingsRow
          icon={<DownloadSimpleIcon />}
          link={DOWNLOAD}
          hint={t('settings.rows.downloadHint')}
          testId="settings-row-download"
        >
          {t('settings.rows.download')}
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup label={t('settings.groups.help')}>
        <ReplayTutorialRow />
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow
          icon={<SignOutIcon />}
          onClick={() => signOut.mutate()}
          disabled={signOut.isPending}
          hint={t('settings.rows.signOutHint')}
          tone="destructive"
          testId="settings-sign-out"
        >
          {t('auth.logout')}
        </SettingsRow>
      </SettingsGroup>
    </SettingsList>
  );
}

/** Settings → Replay tutorial: every screen's tutorial runs again (also after "Don't show again"). */
function ReplayTutorialRow() {
  const { t } = useTranslation();
  const me = useQuery(meQuery);
  const userId = me.data?.user.id ?? null;
  const progress = useQuery({ ...tutorialQuery(userId ?? ''), enabled: userId !== null });
  const replay = useMutation({
    mutationFn: () => replayTutorials(userId ?? ''),
    onSuccess: () => toast.success(t('settings.tutorial.replayed')),
    onError: () => toast.error(t('settings.tutorial.failed')),
  });
  return (
    <SettingsRow
      icon={<ArrowCounterClockwiseIcon />}
      onClick={() => replay.mutate()}
      disabled={userId === null || replay.isPending}
      hint={
        progress.data?.disabled ? t('settings.tutorial.off') : t('settings.tutorial.description')
      }
      testId="settings-replay-tutorial"
    >
      {t('settings.tutorial.replay')}
    </SettingsRow>
  );
}

/** Settings → Language: the same picker as the top bar's. */
function LanguageSettings() {
  const { t } = useTranslation();
  const languageId = useId();
  return (
    <FieldGroup data-testid="language-settings">
      <Field>
        <FieldLabel htmlFor={languageId}>{t('language.label')}</FieldLabel>
        <FieldDescription>{t('settings.language.hint')}</FieldDescription>
        <div>
          <LanguageSelect id={languageId} />
        </div>
      </Field>
    </FieldGroup>
  );
}

/** Settings → Appearance: Light, Dark or System, and the palette, for this browser. */
function AppearanceSettings() {
  const { t } = useTranslation();
  const theme = useTheme();
  const palette = usePalette();
  return (
    <FieldGroup data-testid="appearance-settings">
      <FieldSet>
        <FieldLegend variant="label">{t('theme.label')}</FieldLegend>
        <FieldDescription>{t('settings.appearance.themeHint')}</FieldDescription>
        <ToggleGroup
          type="single"
          variant="outline"
          className="flex-wrap"
          value={theme}
          onValueChange={(value) => {
            if (isTheme(value)) setTheme(value);
          }}
          aria-label={t('theme.label')}
        >
          {THEMES.map((option) => {
            const Icon = THEME_ICONS[option];
            return (
              <ToggleGroupItem key={option} value={option}>
                <Icon />
                {t(`theme.${option}`)}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </FieldSet>
      <FieldSeparator />
      <FieldSet>
        <FieldLegend variant="label">{t('palette.label')}</FieldLegend>
        <FieldDescription>{t('settings.appearance.paletteHint')}</FieldDescription>
        <ToggleGroup
          type="single"
          variant="outline"
          className="flex-wrap"
          value={palette}
          onValueChange={(value) => {
            if (isPalette(value)) setPalette(value);
          }}
          aria-label={t('palette.label')}
        >
          {PALETTES.map((option) => (
            <ToggleGroupItem key={option} value={option}>
              <PaletteSwatch palette={option} />
              {t(`palette.${option}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>
    </FieldGroup>
  );
}
