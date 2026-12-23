// SPDX-License-Identifier: AGPL-3.0-only
import { DEFAULT_PERSON_VOLUME, MAX_PERSON_VOLUME, personMenuAbilities } from '@openlive/client';
import {
  ArrowCounterClockwise,
  CornersIn,
  CornersOut,
  Microphone,
  MicrophoneSlash,
  UserMinus,
  VideoCameraSlash,
} from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/ui.tsx';
import { Group, ListRow, Sheet } from '../../components/ui/index.ts';
import { font, useTheme } from '../../theme.ts';
import type { RoomVoice } from '../hooks.ts';
import { VolumeSlider } from './VolumeSlider.tsx';

/**
 * Someone in voice (the web's PersonMenu): their volume, 0 to 200 % and remembered, their camera
 * large, and for owners and admins (personMenuAbilities) mute for everyone, turn their camera off
 * and remove from voice. Nothing for yourself.
 */
export function PersonSheet({
  v,
  userId,
  status,
  onClose,
}: {
  v: RoomVoice;
  userId: string;
  /** "In voice, camera on". */
  status: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [confirmKick, setConfirmKick] = useState(false);
  const { room, camera, session } = v;
  const { client, moderation } = session.parts;
  const participant = room.voice.participants.find((p) => p.userId === userId);
  const member = room.members.find((m) => m.userId === userId);
  if (!participant) return null;
  const name = member?.displayName ?? t('mobile.voice.someone');
  const volume = v.voice.volumes[userId] ?? DEFAULT_PERSON_VOLUME;
  const percent = Math.round(volume * 100);
  const abilities = personMenuAbilities(
    {
      userId: room.voice.selfId ?? '',
      role: room.you?.role ?? null,
      canModerate: room.you?.permissions.canModerate === true,
    },
    { userId, role: member?.role ?? 'guest', camera: participant.camera === true },
  );
  const onCamera = camera.remote[userId] !== undefined;
  const large = camera.enlarged === userId;
  const done = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Sheet
      open
      grouped
      onClose={onClose}
      title={name}
      description={status}
      leading={<Avatar name={name} url={member?.avatarUrl} size={40} />}
    >
      <Group
        footnote={
          volume > 1
            ? `${t('mobile.voice.volumeHint')} ${t('voice.boostWarning')}`
            : t('mobile.voice.volumeHint')
        }
      >
        <View style={styles.volume}>
          <View style={styles.volumeHead}>
            <Text style={[styles.label, { color: colors.foreground }]}>
              {t('mobile.voice.volumeForYou')}
            </Text>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              {t('voice.percent', { value: percent })}
            </Text>
          </View>
          <VolumeSlider
            value={percent}
            max={MAX_PERSON_VOLUME * 100}
            step={5}
            label={t('voice.volume', { name })}
            onChange={(value) => client.setVolume(userId, value / 100)}
          />
        </View>
        {volume !== DEFAULT_PERSON_VOLUME ? (
          <ListRow
            icon={ArrowCounterClockwise}
            title={t('mobile.voice.reset')}
            onPress={() => client.setVolume(userId, DEFAULT_PERSON_VOLUME)}
          />
        ) : null}
      </Group>
      {onCamera || abilities.serverMute || abilities.cameraOff ? (
        <Group>
          {onCamera ? (
            <ListRow
              icon={large ? CornersIn : CornersOut}
              title={t(large ? 'mobile.voice.cameraSmall' : 'mobile.voice.cameraLarge')}
              onPress={done(() => session.parts.camera.enlarge(large ? null : userId))}
            />
          ) : null}
          {abilities.serverMute ? (
            <ListRow
              icon={participant.serverMuted ? Microphone : MicrophoneSlash}
              title={t(participant.serverMuted ? 'voice.serverUnmute' : 'voice.serverMute')}
              onPress={done(() => moderation.serverMute(userId, !participant.serverMuted))}
            />
          ) : null}
          {abilities.cameraOff ? (
            <ListRow
              icon={VideoCameraSlash}
              title={t('voice.cameraOff')}
              onPress={done(() => moderation.cameraOff(userId))}
            />
          ) : null}
        </Group>
      ) : null}
      {abilities.kick ? (
        <Group footnote={confirmKick ? t('mobile.voice.kickConfirm', { name }) : undefined}>
          <ListRow
            icon={UserMinus}
            tone="destructive"
            title={t(confirmKick ? 'mobile.voice.kickAgain' : 'voice.kick')}
            onPress={confirmKick ? done(() => moderation.kick(userId)) : () => setConfirmKick(true)}
          />
        </Group>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  volume: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  volumeHead: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
});
