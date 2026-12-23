// SPDX-License-Identifier: AGPL-3.0-only
import { NOTICE_KINDS } from '@openlive/client';
import {
  BellSlash,
  DesktopTower,
  DeviceMobile,
  Devices as DevicesIcon,
  Warning,
} from 'phosphor-react-native';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { useDevices, useRevokeDevice, useRevokeSession, useSessions } from '../account-queries.ts';
import { Badge, Button, InstanceIcon } from '../components/ui.tsx';
import { EmptyState, Group, ListRow, Skeleton, SwitchRow } from '../components/ui/index.ts';
import i18n from '../i18n/index.ts';
import { formatWhen, sessionName, sessionWhen } from '../lib/account-view.ts';
import { serverLabel } from '../lib/host.ts';
import type { SavedInstance } from '../lib/storage.ts';
import { noticeSettings } from '../notices/notify.ts';
import { usePush } from '../push/index.tsx';
import { useInstances } from '../state.tsx';
import { useTheme } from '../theme.ts';
import { ErrorLine, QueryFailure } from './space/shared.tsx';

const when = (at: number) => formatWhen(at, i18n.language);

/** Settings > Sessions: the browsers and apps signed in to the account, each with a revoke button. */
export function SessionsSection({ origin }: { origin: string }) {
  const { t } = useTranslation();
  const sessions = useSessions(origin);
  const revoke = useRevokeSession(origin);
  return (
    <>
      <ErrorLine error={revoke.error} />
      {sessions.isPending ? <Skeleton height={122} /> : null}
      {sessions.isError ? (
        <QueryFailure error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : null}
      {sessions.data ? (
        <Group>
          {sessions.data.map((session) => {
            const name = sessionName(session, t);
            return (
              <ListRow
                key={session.id}
                icon={session.kind === 'app' ? DeviceMobile : DevicesIcon}
                title={name}
                description={sessionWhen(session, t, when)}
                trailing={
                  session.current ? (
                    <Badge
                      tone="outline"
                      label={t(
                        session.kind === 'app'
                          ? 'settings.sessions.currentApp'
                          : 'settings.sessions.current',
                      )}
                    />
                  ) : (
                    <Button
                      size="sm"
                      label={t('settings.sessions.revoke')}
                      accessibilityLabel={t('settings.sessions.revokeLabel', { name })}
                      variant="outline"
                      disabled={revoke.isPending}
                      onPress={() => revoke.mutate(session.id)}
                    />
                  )
                }
              />
            );
          })}
        </Group>
      ) : null}
    </>
  );
}

/** Settings > Paired computers: the helpers with a revoke button (their live status needs the hub). */
export function DevicesSection({ origin }: { origin: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const devices = useDevices(origin);
  const revoke = useRevokeDevice(origin);
  return (
    <>
      <ErrorLine error={revoke.error} />
      {devices.isPending ? <Skeleton height={76} /> : null}
      {devices.isError ? (
        <QueryFailure error={devices.error} onRetry={() => void devices.refetch()} />
      ) : null}
      {devices.data?.length === 0 ? (
        <EmptyState
          icon={<DesktopTower size={22} color={colors.mutedForeground} />}
          title={t('settings.devices.none')}
          description={t('settings.devices.empty')}
        />
      ) : null}
      {devices.data && devices.data.length > 0 ? (
        <Group>
          {devices.data.map((device) => (
            <ListRow
              key={device.deviceId}
              icon={DesktopTower}
              title={device.name}
              description={[
                t('settings.devices.system', {
                  os: t(`download.os.${device.os}`),
                  arch: device.arch,
                  version: device.helperVersion,
                }),
                device.lastSeenAt !== undefined
                  ? t('settings.devices.lastSeen', { date: when(device.lastSeenAt) })
                  : t('settings.devices.pairedAt', { date: when(device.createdAt) }),
              ].join('\n')}
              truncate="title"
              trailing={
                <Button
                  size="sm"
                  label={t('settings.devices.revoke')}
                  accessibilityLabel={t('settings.devices.revokeLabel', { name: device.name })}
                  variant="outline"
                  disabled={revoke.isPending}
                  onPress={() => revoke.mutate(device.deviceId)}
                />
              }
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

const PUSH_KINDS = ['mentions', 'streams'] as const;

/** Settings > Notifications: what one server sends to this phone while the app is closed. */
export function PushSection({ server }: { server: SavedInstance }) {
  const { t } = useTranslation();
  const { instances } = useInstances();
  const { status, choice, choose } = usePush(server);
  const about = {
    title: serverLabel(server, instances),
    titleLeading: <InstanceIcon origin={server.origin} iconUrl={server.iconUrl} size={20} />,
  };
  if (status === 'none' || status === 'unavailable') {
    return (
      <Group {...about}>
        <ListRow
          icon={BellSlash}
          title={t(`push.settings.${status}`)}
          description={t(`push.settings.${status}Hint`)}
        />
      </Group>
    );
  }
  const trouble = choice.on && (status === 'blocked' || status === 'error') ? status : null;
  const kinds = choice.on && trouble === null;
  return (
    <Group {...about} footnote={t('push.settings.footnote')}>
      <SwitchRow
        title={t('push.settings.on')}
        description={t('push.settings.onHint')}
        value={choice.on}
        disabled={status === 'checking'}
        onValueChange={(on) => choose({ on })}
      />
      {trouble ? (
        <ListRow
          icon={Warning}
          title={t(`push.settings.${trouble}`)}
          description={t(`push.settings.${trouble}Hint`)}
          chevron={trouble === 'blocked'}
          onPress={trouble === 'blocked' ? () => void Linking.openSettings() : () => choose({})}
        />
      ) : null}
      {kinds
        ? PUSH_KINDS.map((kind) => (
            <SwitchRow
              key={kind}
              title={t(`push.settings.${kind}`)}
              description={t(`push.settings.${kind}Hint`)}
              value={choice[kind]}
              disabled={status === 'checking'}
              onValueChange={(on) => choose({ [kind]: on })}
            />
          ))
        : null}
    </Group>
  );
}

/** Settings > Notifications: "mute all" (the toasts stay), and each sound on or off. */
export function NoticesSection() {
  const { t } = useTranslation();
  const settings = useNoticeSettings();
  return (
    <>
      <Group title={t('push.settings.open')} footnote={t('notices.settings.description')}>
        <SwitchRow
          title={t('notices.settings.muteAll')}
          description={t('notices.settings.muteAllHint')}
          value={settings.muted}
          onValueChange={(muted) => noticeSettings.update({ muted })}
        />
      </Group>
      <Group title={t('sounds.label')}>
        {NOTICE_KINDS.map((kind) => (
          <SwitchRow
            key={kind}
            title={t(`notices.settings.kinds.${kind}`)}
            description={t(`notices.settings.hints.${kind}`)}
            value={settings.events[kind]}
            onValueChange={(on) => noticeSettings.update({ events: { [kind]: on } })}
          />
        ))}
      </Group>
    </>
  );
}

/** The sounds of the notices on this phone. */
export const useNoticeSettings = () =>
  useSyncExternalStore(noticeSettings.subscribe, noticeSettings.get);
