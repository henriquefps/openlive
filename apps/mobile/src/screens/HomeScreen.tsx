// SPDX-License-Identifier: AGPL-3.0-only
import type { JoinByCodeResult } from '@openlive/client';
import {
  ArrowCircleUp,
  ArrowUpRight,
  DownloadSimple,
  GearSix,
  HardDrives,
  Hash,
  Plus,
  QrCode,
  X,
} from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { useAppUpdate } from '../app-update.tsx';
import { InstanceIcon } from '../components/ui.tsx';
import { EmptyState, Group, GroupedPage, IconButton, ListRow } from '../components/ui/index.ts';
import { sizeInMb } from '../lib/app-update.ts';
import { hostOf } from '../lib/host.ts';
import { useInstances } from '../state.tsx';
import { useTheme } from '../theme.ts';
import { JoinRoomSheet } from './JoinRoomSheet.tsx';

/** The instances on this phone, like the accounts of a Mastodon app: tap one to switch to it. */
export function HomeScreen({
  onOpen,
  onAdd,
  onSettings,
  onScan,
  onJoinedRoom,
}: {
  onOpen: (origin: string) => void;
  onAdd: () => void;
  onSettings: () => void;
  onScan: () => void;
  /** A quick room joined by its code, on `origin`. */
  onJoinedRoom: (origin: string, joined: JoinByCodeResult) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { instances } = useInstances();
  const [joining, setJoining] = useState(false);
  const { update, dismiss } = useAppUpdate();
  const mb = update ? sizeInMb(update.size) : null;
  const canJoin = instances.some((i) => i.user);
  return (
    <GroupedPage
      title={t('home.title')}
      intro={instances.length > 0 ? t('home.intro') : undefined}
      actions={<IconButton icon={GearSix} label={t('settings.open')} onPress={onSettings} />}
    >
      {update ? (
        <Group>
          <ListRow
            icon={ArrowCircleUp}
            title={t('home.update.title')}
            description={
              mb
                ? t('home.update.versionSize', { version: update.version, size: mb })
                : t('home.update.version', { version: update.version })
            }
            trailing={
              <IconButton
                icon={X}
                size={44}
                color={colors.mutedForeground}
                label={t('home.update.dismiss')}
                onPress={dismiss}
              />
            }
          />
          <ListRow
            icon={DownloadSimple}
            title={t('home.update.downloadLabel', { version: update.version })}
            tone="strong"
            trailing={<ArrowUpRight size={16} color={colors.mutedForeground} />}
            onPress={() => void Linking.openURL(update.url).catch(() => undefined)}
          />
        </Group>
      ) : null}
      {instances.length === 0 ? (
        <EmptyState
          icon={<HardDrives size={22} color={colors.mutedForeground} />}
          title={t('home.empty')}
          description={t('home.emptyHint')}
        />
      ) : (
        <Group leadingSize={36}>
          {instances.map((instance) => (
            <ListRow
              key={instance.origin}
              leading={<InstanceIcon inRow name={instance.name} iconUrl={instance.iconUrl} />}
              title={instance.name}
              description={[
                ...(instance.name === hostOf(instance.origin) ? [] : [hostOf(instance.origin)]),
                instance.user
                  ? t('home.signedInAs', { name: instance.user.displayName })
                  : t('home.signedOut'),
              ].join('\n')}
              truncate="all"
              chevron
              onPress={() => onOpen(instance.origin)}
            />
          ))}
        </Group>
      )}
      <Group footnote={canJoin ? t('home.codeHint') : undefined}>
        <ListRow icon={Plus} title={t('home.add')} tone="action" onPress={onAdd} />
        {canJoin ? (
          <ListRow
            icon={Hash}
            title={t('mobile.join.entry')}
            tone="strong"
            onPress={() => setJoining(true)}
          />
        ) : null}
        <ListRow icon={QrCode} title={t('add.scan')} tone="strong" onPress={onScan} />
      </Group>
      <JoinRoomSheet
        open={joining}
        onClose={() => setJoining(false)}
        origins={instances.flatMap((i) => (i.user ? [i.origin] : []))}
        onJoined={onJoinedRoom}
      />
    </GroupedPage>
  );
}
