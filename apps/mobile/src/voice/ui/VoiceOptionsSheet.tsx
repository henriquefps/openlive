// SPDX-License-Identifier: AGPL-3.0-only
import { CameraRotate, EarSlash, Headphones, PhoneDisconnect } from 'phosphor-react-native';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceRow, Group, ListRow, Sheet } from '../../components/ui/index.ts';
import { type RoutePreference, setRoute, voice as nativeVoice } from '../../voice-native/index.ts';
import type { RoomVoice } from '../hooks.ts';
import { voiceSessions } from '../host.ts';

const RADIOS = 'radiogroup';
const ROUTES: RoutePreference[] = ['auto', 'speaker', 'earpiece'];

/**
 * What is rare in a call: where the sound comes from, open microphone or push to talk, and the
 * front or back camera. A headset is used by Automatic; the system picks which when there are two.
 */
export function VoiceOptionsSheet({
  v,
  withCall,
  onClose,
}: {
  v: RoomVoice;
  /** Landscape has no room for Deafen and Leave: they join the last group. */
  withCall: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { active, available, route } = useSyncExternalStore(
    nativeVoice.subscribe,
    nativeVoice.getSnapshot,
  );
  const { client, camera } = v.session.parts;
  const { deafened, pushToTalk } = v.voice;
  const flip = v.hasCamera && v.camera.phase === 'on';
  const headset = active === 'wired' || active === 'bluetooth';
  const done = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Sheet open grouped onClose={onClose} title={t('mobile.voice.options')}>
      <Group title={t('mobile.voice.routeTitle')} accessibilityRole={RADIOS}>
        {ROUTES.filter((r) => r !== 'earpiece' || available.includes('earpiece')).map((r) => (
          <ChoiceRow
            key={r}
            title={t(`mobile.voice.route.${r}`)}
            description={
              r !== 'auto'
                ? undefined
                : headset
                  ? t('mobile.voice.route.playingThrough', {
                      route: t(`mobile.voice.route.${active}`),
                    })
                  : t('mobile.voice.route.autoHint')
            }
            selected={route === r}
            onSelect={() => setRoute(r)}
          />
        ))}
      </Group>
      <Group title={t('mobile.voice.mode.title')} accessibilityRole={RADIOS}>
        <ChoiceRow
          title={t('mobile.voice.mode.open')}
          selected={!pushToTalk}
          onSelect={() => client.setPushToTalk(false)}
        />
        <ChoiceRow
          title={t('mobile.voice.mode.ptt')}
          selected={pushToTalk}
          onSelect={() => client.setPushToTalk(true)}
        />
      </Group>
      {flip || withCall ? (
        <Group>
          {flip ? (
            <ListRow
              icon={CameraRotate}
              title={t('mobile.voice.flipCamera')}
              onPress={done(() => void camera.flip())}
            />
          ) : null}
          {withCall ? (
            <>
              <ListRow
                icon={deafened ? EarSlash : Headphones}
                title={t(deafened ? 'voice.undeafen' : 'voice.deafen')}
                onPress={done(() => client.setDeafened(!deafened))}
              />
              <ListRow
                icon={PhoneDisconnect}
                tone="destructive"
                title={t('mobile.voice.leaveVoice')}
                onPress={done(() => voiceSessions.leave())}
              />
            </>
          ) : null}
        </Group>
      ) : null}
    </Sheet>
  );
}
