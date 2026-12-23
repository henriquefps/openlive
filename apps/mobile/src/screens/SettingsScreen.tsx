// SPDX-License-Identifier: AGPL-3.0-only
import { loadPrefs, NOTICE_KINDS, savePrefs } from '@openlive/client';
import Constants from 'expo-constants';
import type { TFunction } from 'i18next';
import {
  Bell,
  Camera,
  Desktop,
  DeviceMobile,
  DiscordLogo,
  ImageSquare,
  Info,
  Microphone,
  Palette,
  PictureInPicture,
  SignOut,
  Translate,
  Trash,
} from 'phosphor-react-native';
import { type ComponentProps, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useDevices, useSessions } from '../account-queries.ts';
import { Avatar, AvatarSourceProvider, Body, Button, Field } from '../components/ui.tsx';
import {
  ChoiceRow,
  type Confirmation,
  ConfirmSheet,
  Group,
  GroupedPage,
  ListRow,
  Skeleton,
  SwitchRow,
} from '../components/ui/index.ts';
import { useApi, useAuthHeaders } from '../hooks.ts';
import { DISPLAY_NAME_MAX, nameProblem } from '../lib/avatar.ts';
import type { SettingsPage } from '../lib/navigation.ts';
import { paletteColors } from '../lib/palette.ts';
import { LANGUAGES, type LanguageChoice, PALETTES, THEMES } from '../lib/settings.ts';
import { toast } from '../notices/notify.ts';
import { CAMERA, choosePhoto, GALLERY, type PhotoSource } from '../photo.ts';
import { pipSetting, pipSupported } from '../player/pip.ts';
import { useMe, useProfileActions } from '../queries.ts';
import { setLanguage, setPalette, setTheme, useSettings } from '../settings.ts';
import { useInstances } from '../state.tsx';
import { useTheme } from '../theme.ts';
import { voicePrefsStore } from '../voice/store.ts';
import {
  DevicesSection,
  NoticesSection,
  PushSection,
  SessionsSection,
  useNoticeSettings,
} from './settings-cards.tsx';
import { QueryFailure, useErrorToast } from './space/shared.tsx';

/** The title and the way back of a settings page. */
type Page = Pick<ComponentProps<typeof GroupedPage>, 'title' | 'onBack' | 'backTo'>;

const VERSION = Constants.expoConfig?.version ?? '';

/**
 * The settings: a short list, one page per subject with its value on the row. This phone's
 * language, look, voice and notices and, when opened from a server, the account there (profile,
 * sessions, paired computers) and signing out of it.
 */
export function SettingsScreen({
  origin,
  page,
  onPage,
  onBack,
  onVoiceDebug,
  onSignedOut,
}: {
  origin?: string | undefined;
  /** The page open over the list. */
  page?: SettingsPage | undefined;
  onPage: (page: SettingsPage) => void;
  /** From a page to the list, from the list out of the settings. */
  onBack: () => void;
  onVoiceDebug: () => void;
  /** Called before the sign-out starts, so the screens above the server's go away first. */
  onSignedOut: (origin: string) => void;
}) {
  const { t } = useTranslation();
  const { instances, signOut } = useInstances();
  const { theme, language } = useSettings();
  const instance = origin ? instances.find((i) => i.origin === origin) : undefined;
  const account = instance?.user ? { ...instance, user: instance.user } : undefined;
  const headers = useAuthHeaders(useApi(origin ?? ''));
  const sessions = useSessions(origin ?? '', account !== undefined);
  const devices = useDevices(origin ?? '', account !== undefined);
  const notices = useNoticeSettings();
  const pip = useSyncExternalStore(pipSetting.subscribe, pipSetting.get);
  const [pushToTalk, setPushToTalk] = useState(() => loadPrefs(voicePrefsStore).pushToTalk);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const changePushToTalk = (next: boolean) => {
    setPushToTalk(next);
    savePrefs({ ...loadPrefs(voicePrefsStore), pushToTalk: next }, voicePrefsStore);
  };

  const askSignOut = (server: NonNullable<typeof account>) =>
    setConfirmation({
      title: t('settings.signOutConfirm', { server: server.name }),
      message: t('settings.signOutHint', { server: server.name }),
      action: t('settings.signOut'),
      onConfirm: () => {
        onSignedOut(server.origin);
        void signOut(server.origin);
      },
    });

  const link = (to: SettingsPage, title: string) => ({
    title,
    chevron: true,
    onPress: () => onPage(to),
  });
  const rows: Record<SettingsPage, ReturnType<typeof link>> = {
    profile: link('profile', t('settings.profile')),
    sessions: link('sessions', t('settings.sessions.title')),
    language: link('language', t('settings.language')),
    appearance: link('appearance', t('settings.appearance.title')),
    voice: link('voice', t('settings.voice')),
    player: link('player', t('settings.player.title')),
    notifications: link('notifications', t('notices.settings.title')),
    devices: link('devices', t('settings.devices.title')),
    about: link('about', t('settings.about')),
  };
  const shell = page && { title: rows[page].title, onBack, backTo: t('settings.title') };
  const on = NOTICE_KINDS.filter((kind) => notices.events[kind]).length;

  return (
    <AvatarSourceProvider origin={origin ?? ''} headers={headers}>
      {/* Stays mounted under a page, so back finds it where it was scrolled. */}
      <View style={page ? styles.hidden : styles.fill}>
        <GroupedPage
          title={t('settings.title')}
          intro={account ? t('settings.introAccount') : t('settings.introPhone')}
          onBack={onBack}
          backTo={instance?.name ?? t('home.title')}
        >
          {account ? (
            <Group title={t('settings.groups.account')} leadingSize={36}>
              <ListRow
                {...rows.profile}
                leading={
                  <Avatar name={account.user.displayName} url={account.user.avatarUrl} size={36} />
                }
                title={account.user.displayName}
                description={t('settings.profileHint')}
                truncate="title"
              />
              <ListRow
                {...rows.sessions}
                icon={DeviceMobile}
                value={
                  sessions.data && t('settings.values.sessions', { count: sessions.data.length })
                }
              />
            </Group>
          ) : null}
          <Group title={t('settings.groups.preferences')}>
            <ListRow {...rows.language} icon={Translate} value={languageLabel(language, t)} />
            <ListRow {...rows.appearance} icon={Palette} value={t(`theme.${theme}`)} />
            <ListRow
              {...rows.voice}
              icon={Microphone}
              value={t(pushToTalk ? 'mobile.voice.mode.ptt' : 'mobile.voice.mode.open')}
            />
            {pipSupported ? (
              <ListRow
                {...rows.player}
                icon={PictureInPicture}
                value={t(pip ? 'settings.player.on' : 'settings.player.off')}
              />
            ) : null}
            <ListRow
              {...rows.notifications}
              icon={Bell}
              value={
                notices.muted
                  ? t('settings.values.muted')
                  : t('settings.values.notices', { count: on })
              }
            />
          </Group>
          <Group title={account ? t('settings.devicesAndHelp') : t('settings.groups.help')}>
            {account ? (
              <ListRow
                {...rows.devices}
                icon={Desktop}
                value={devices.data && String(devices.data.length)}
              />
            ) : null}
            <ListRow {...rows.about} icon={Info} value={VERSION} />
          </Group>
          {account ? (
            <Group
              title={t('settings.signOut')}
              footnote={t('settings.signOutHint', { server: account.name })}
            >
              <ListRow
                icon={SignOut}
                title={t('settings.signOut')}
                tone="destructive"
                onPress={() => askSignOut(account)}
              />
            </Group>
          ) : null}
        </GroupedPage>
        <ConfirmSheet confirmation={confirmation} onClose={() => setConfirmation(null)} />
      </View>
      {shell && page === 'profile' && account ? (
        <ProfilePage origin={account.origin} page={shell} />
      ) : null}
      {shell && page === 'sessions' && account ? (
        <GroupedPage {...shell} intro={t('settings.sessions.screen')}>
          <SessionsSection origin={account.origin} />
        </GroupedPage>
      ) : null}
      {shell && page === 'language' ? (
        <GroupedPage {...shell} intro={t('settings.languageIntro')}>
          <Group accessibilityRole="radiogroup">
            {LANGUAGES.map((value) => (
              <ChoiceRow
                key={value}
                title={languageLabel(value, t)}
                description={value === 'system' ? t('settings.languageSystemHint') : undefined}
                selected={value === language}
                onSelect={() => setLanguage(value)}
              />
            ))}
          </Group>
        </GroupedPage>
      ) : null}
      {shell && page === 'appearance' ? <AppearancePage page={shell} /> : null}
      {shell && page === 'voice' ? (
        <GroupedPage {...shell} intro={t('settings.voiceIntro')}>
          <Group>
            <SwitchRow
              title={t('settings.pushToTalk')}
              description={t('settings.pushToTalkHint')}
              value={pushToTalk}
              onValueChange={changePushToTalk}
            />
          </Group>
        </GroupedPage>
      ) : null}
      {shell && page === 'player' ? (
        <GroupedPage {...shell} intro={t('settings.player.intro')}>
          <Group footnote={t('settings.player.footnote')}>
            <SwitchRow
              title={t('settings.player.opens')}
              description={t('settings.player.opensHint')}
              value={pip}
              onValueChange={pipSetting.set}
            />
          </Group>
        </GroupedPage>
      ) : null}
      {shell && page === 'notifications' ? (
        <GroupedPage {...shell}>
          {(account ? [account] : instances.filter((i) => i.user)).map((server) => (
            <PushSection key={server.origin} server={server} />
          ))}
          <NoticesSection />
        </GroupedPage>
      ) : null}
      {shell && page === 'devices' && account ? (
        <GroupedPage {...shell} intro={t('settings.devices.description')}>
          <DevicesSection origin={account.origin} />
        </GroupedPage>
      ) : null}
      {shell && page === 'about' ? <AboutPage page={shell} onVoiceDebug={onVoiceDebug} /> : null}
    </AvatarSourceProvider>
  );
}

function languageLabel(value: LanguageChoice, t: TFunction): string {
  // A language is named in itself, whatever the interface speaks.
  if (value === 'system') return t('settings.languageSystem');
  return value === 'en' ? 'English' : 'Português';
}

function AppearancePage({ page }: { page: Page }) {
  const { t } = useTranslation();
  const { theme, palette } = useSettings();
  const { mode } = useTheme();
  return (
    <GroupedPage {...page} intro={t('settings.appearanceIntro')}>
      <Group
        title={t('theme.label')}
        footnote={t('settings.theme.description')}
        accessibilityRole="radiogroup"
      >
        {THEMES.map((value) => (
          <ChoiceRow
            key={value}
            title={t(`theme.${value}`)}
            selected={value === theme}
            onSelect={() => setTheme(value)}
          />
        ))}
      </Group>
      <Group
        title={t('palette.label')}
        footnote={t('settings.palette.description')}
        accessibilityRole="radiogroup"
      >
        {PALETTES.map((value) => (
          <ChoiceRow
            key={value}
            leading={
              <View
                style={[styles.swatch, { backgroundColor: paletteColors(value, mode).primary }]}
              />
            }
            title={t(`palette.${value}`)}
            selected={value === palette}
            onSelect={() => setPalette(value)}
          />
        ))}
      </Group>
    </GroupedPage>
  );
}

function AboutPage({ page, onVoiceDebug }: { page: Page; onVoiceDebug: () => void }) {
  const { t } = useTranslation();
  // Tapping the version five times shows the voice test: a debug screen, not for everyday use.
  const [taps, setTaps] = useState(0);
  return (
    <GroupedPage {...page} intro={t('settings.aboutIntro')}>
      <Group>
        <Pressable accessibilityRole="text" onPress={() => setTaps((n) => n + 1)}>
          <ListRow title={t('settings.version')} value={VERSION} />
        </Pressable>
        {taps >= 5 ? (
          <ListRow title={t('voice.debug.open')} chevron onPress={onVoiceDebug} />
        ) : null}
      </Group>
    </GroupedPage>
  );
}

/** Name and photo on one server. */
function ProfilePage({ origin, page }: { origin: string; page: Page }) {
  const { t } = useTranslation();
  const me = useMe(origin);
  const actions = useProfileActions(origin);
  const user = me.data?.user;
  const avatar = me.data?.avatar;
  const [name, setName] = useState<string | null>(null);
  const onError = useErrorToast();

  const busy =
    actions.rename.isPending ||
    actions.upload.isPending ||
    actions.remove.isPending ||
    actions.discord.isPending;
  const shown = name ?? user?.displayName ?? '';
  const problem = name === null ? null : nameProblem(name);
  const changed = user !== undefined && name !== null && name.trim() !== user.displayName;

  const save = () => {
    if (!changed || problem) return;
    actions.rename.mutate(name.trim(), {
      onSuccess: () => {
        setName(null);
        toast(t('settings.nameSaved'));
      },
      onError,
    });
  };

  const pick = async (source: PhotoSource) => {
    const photo = await choosePhoto(source);
    if (!photo.ok) {
      if (photo.reason === 'cancelled') return;
      const text = {
        denied: t('settings.photo.denied'),
        size: t('settings.photo.tooBig'),
        unreadable: t('settings.photo.unreadable'),
      }[photo.reason];
      toast(text, { kind: 'warning' });
      return;
    }
    actions.upload.mutate(photo, {
      onSuccess: () => toast(t('settings.photo.saved')),
      onError,
    });
  };

  const remove = () => {
    actions.remove.mutate(undefined, {
      onSuccess: () => toast(t('settings.photo.removed')),
      onError,
    });
  };

  const useDiscord = () => {
    actions.discord.mutate(undefined, {
      onSuccess: () => toast(t('settings.photo.saved')),
      onError,
    });
  };

  const offerDiscord =
    avatar?.discordAvailable === true && !(avatar.source === 'discord' && user?.avatarUrl);

  return (
    <GroupedPage
      {...page}
      intro={t('settings.profileIntro')}
      footer={
        changed ? (
          <>
            <Button label={t('mobile.discard')} variant="outline" onPress={() => setName(null)} />
            <Button
              label={t('settings.save')}
              busy={actions.rename.isPending}
              disabled={problem !== null || busy}
              onPress={save}
            />
          </>
        ) : undefined
      }
    >
      {user ? (
        <>
          <View style={styles.photo}>
            <Avatar name={user.displayName} url={user.avatarUrl} size={96} />
          </View>
          <View style={styles.field}>
            <Field
              label={t('settings.name')}
              value={shown}
              onChangeText={setName}
              autoComplete="nickname"
              maxLength={DISPLAY_NAME_MAX + 20}
              returnKeyType="done"
              invalid={problem !== null}
              onSubmitEditing={save}
            />
            {problem ? (
              <Body tone="destructive">
                {problem === 'required'
                  ? t('settings.nameRequired')
                  : t('settings.nameTooLong', { max: DISPLAY_NAME_MAX })}
              </Body>
            ) : null}
          </View>
          <Group title={t('settings.photo.title')}>
            <ListRow
              icon={ImageSquare}
              title={t('settings.photo.gallery')}
              disabled={busy}
              onPress={() => void pick(GALLERY)}
            />
            <ListRow
              icon={Camera}
              title={t('settings.photo.camera')}
              disabled={busy}
              onPress={() => void pick(CAMERA)}
            />
            {offerDiscord ? (
              <ListRow
                icon={DiscordLogo}
                title={t('settings.photo.discord')}
                disabled={busy}
                onPress={useDiscord}
              />
            ) : null}
          </Group>
          {user.avatarUrl ? (
            <Group>
              <ListRow
                icon={Trash}
                title={t('settings.photo.remove')}
                tone="destructive"
                disabled={busy}
                onPress={remove}
              />
            </Group>
          ) : null}
        </>
      ) : me.isError ? (
        <QueryFailure error={me.error} onRetry={() => void me.refetch()} />
      ) : (
        <Skeleton height={160} />
      )}
    </GroupedPage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  photo: { alignItems: 'center' },
  field: { gap: 6 },
  swatch: { width: 20, height: 20, borderRadius: 10 },
});
