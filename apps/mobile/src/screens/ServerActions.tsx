// SPDX-License-Identifier: AGPL-3.0-only
import { SignOut, Trash } from 'phosphor-react-native';
import { useTranslation } from 'react-i18next';
import { InstanceIcon } from '../components/ui.tsx';
import { type Confirmation, Group, ListRow } from '../components/ui/index.ts';
import { serverLabel } from '../lib/host.ts';
import type { SavedInstance } from '../lib/storage.ts';
import { useInstances } from '../state.tsx';

/**
 * Leaving a server: signing out of it, and taking it off the phone. Rarely wanted and hard to
 * undo, so they live one step away from the server's screen: at the end of its account's
 * settings, or behind the dots when nobody is signed in there.
 */
export function ServerActions({
  server,
  ask,
  onSignedOut,
  onRemoved,
  titled = false,
}: {
  server: SavedInstance;
  /** Shows the question (ConfirmSheet) before anything happens. */
  ask: (confirmation: Confirmation) => void;
  /** Called before the sign-out starts, so the screens above the server's go away first. */
  onSignedOut?: ((origin: string) => void) | undefined;
  /** Called before the server goes, for the same reason. */
  onRemoved: (origin: string) => void;
  /** Names the server above the rows, where nothing else on screen does. */
  titled?: boolean;
}) {
  const { t } = useTranslation();
  const { instances, signOut, remove } = useInstances();
  const { origin } = server;
  const label = serverLabel(server, instances);
  return (
    <Group
      title={titled ? label : undefined}
      titleLeading={<InstanceIcon origin={origin} iconUrl={server.iconUrl} size={20} />}
    >
      {server.user ? (
        <ListRow
          icon={SignOut}
          title={t('instance.signOut')}
          description={t('instance.signOutHint')}
          onPress={() =>
            ask({
              title: t('settings.signOutConfirm', { server: label }),
              message: t('instance.signOutHint'),
              action: t('settings.signOut'),
              onConfirm: () => {
                onSignedOut?.(origin);
                void signOut(origin);
              },
            })
          }
        />
      ) : null}
      <ListRow
        icon={Trash}
        title={t('instance.remove')}
        description={t('instance.removeHint')}
        tone="destructive"
        onPress={() =>
          ask({
            title: t('instance.removeConfirm', { server: label }),
            message: t('instance.removeHint'),
            action: t('instance.removeAction'),
            onConfirm: () => {
              onRemoved(origin);
              void remove(origin);
            },
          })
        }
      />
    </Group>
  );
}
