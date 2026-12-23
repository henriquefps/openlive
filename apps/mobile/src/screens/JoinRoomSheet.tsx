// SPDX-License-Identifier: AGPL-3.0-only
import type { JoinByCodeResult } from '@openlive/client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { JoinForm } from '../components/JoinForm.tsx';
import { ChoiceRow, Group, Sheet } from '../components/ui/index.ts';
import { InstanceIcon } from '../components/ui.tsx';
import { hostLine } from '../lib/host.ts';
import { useInstances } from '../state.tsx';

/**
 * The way to a quick room by its code (the web's /join): pick the server when there are several
 * to pick from, then type the code. A server's own screen takes invites here too.
 */
export function JoinRoomSheet({
  open,
  onClose,
  origins,
  onJoined,
  onInvite,
}: {
  open: boolean;
  onClose: () => void;
  /** The servers to join on, all signed in. */
  origins: readonly string[];
  onJoined: (origin: string, joined: JoinByCodeResult) => void;
  /** An invite link or token typed instead of a code. */
  onInvite?: ((token: string) => void) | undefined;
}) {
  const { t } = useTranslation();
  const { instances } = useInstances();
  const [picked, setPicked] = useState<string | null>(null);
  const origin = origins.find((o) => o === picked) ?? origins[0];
  if (origin === undefined) return null;
  return (
    <Sheet
      grouped
      open={open}
      onClose={onClose}
      title={t('join.title')}
      description={onInvite ? undefined : t('join.intro')}
    >
      {origins.length > 1 ? (
        <Group title={t('mobile.join.server')} leadingSize={36} accessibilityRole="radiogroup">
          {instances
            .filter((i) => origins.includes(i.origin))
            .map((i) => (
              <ChoiceRow
                key={i.origin}
                leading={<InstanceIcon origin={i.origin} iconUrl={i.iconUrl} />}
                title={i.name}
                description={hostLine(i)}
                truncate="all"
                selected={i.origin === origin}
                onSelect={() => setPicked(i.origin)}
              />
            ))}
        </Group>
      ) : null}
      <JoinForm
        key={origin}
        origin={origin}
        onRoom={(joined) => {
          onClose();
          onJoined(origin, joined);
        }}
        onInvite={
          onInvite
            ? (token) => {
                onClose();
                onInvite(token);
              }
            : undefined
        }
      />
    </Sheet>
  );
}
