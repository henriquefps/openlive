// SPDX-License-Identifier: AGPL-3.0-only
import type { VoiceParticipant } from '@openlive/client';
import type { Member } from '@openlive/protocol';
import {
  Broadcast,
  EarSlash,
  type Icon,
  MicrophoneSlash,
  VideoCamera,
} from 'phosphor-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '../../components/ui.tsx';
import { Group, ListRow, Sheet } from '../../components/ui/index.ts';
import { sortedMembers } from '../../lib/room-view.ts';
import { useTheme } from '../../theme.ts';
import type { RoomVoice } from '../../voice/hooks.ts';

/** "Speaking, camera on": what someone in voice is doing, as one line. */
export function usePersonStatus(v: RoomVoice, streamers: ReadonlySet<string>) {
  const { t } = useTranslation();
  return (p: VoiceParticipant): string => {
    const parts = [
      v.voice.speaking[p.userId] ? t('mobile.room.status.speaking') : '',
      streamers.has(p.userId) ? t('mobile.room.status.streaming') : '',
      p.serverMuted
        ? t('voice.state.serverMuted')
        : p.deafened
          ? t('voice.state.deafened')
          : p.muted
            ? t('voice.state.muted')
            : '',
      p.camera ? t('voice.state.camera') : '',
    ].filter(Boolean);
    return parts
      .map((part, i) => (i === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1)))
      .join(', ');
  };
}

/** Who is in the room: the ones in voice first, with what they are doing. */
export function PeopleSheet({
  v,
  members,
  streamers,
  selfId,
  onPerson,
  onClose,
}: {
  v: RoomVoice;
  members: readonly Member[];
  streamers: ReadonlySet<string>;
  selfId: string | null;
  /** Someone in voice was tapped, while you are in voice too. */
  onPerson: (userId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const statusOf = usePersonStatus(v, streamers);
  const inVoice = new Map(
    v.hasVoice ? v.room.voice.participants.map((p) => [p.userId, p] as const) : [],
  );
  const sorted = sortedMembers(members, selfId);
  const talking = sorted.filter((m) => inVoice.has(m.userId));
  const others = sorted.filter((m) => !inVoice.has(m.userId));
  const icon = (Glyph: Icon) => <Glyph size={18} color={colors.mutedForeground} />;
  const row = (m: Member) => {
    const p = inVoice.get(m.userId);
    const you = m.userId === selfId;
    const notes = [
      m.role !== 'member' ? t(`roles.${m.role}`) : '',
      m.canStream && m.role === 'guest' ? t('room.present.canStream') : '',
      !p && streamers.has(m.userId) ? t('mobile.room.status.streaming') : '',
    ].filter(Boolean);
    return (
      <ListRow
        key={m.userId}
        leading={<Avatar name={m.displayName} url={m.avatarUrl} size={32} />}
        title={you ? t('mobile.voice.you') : m.displayName}
        description={(p ? statusOf(p) : '') || notes.join(', ') || undefined}
        trailing={
          <View style={styles.icons}>
            {streamers.has(m.userId) ? icon(Broadcast) : null}
            {p?.camera ? icon(VideoCamera) : null}
            {p?.deafened
              ? icon(EarSlash)
              : p?.muted || p?.serverMuted
                ? icon(MicrophoneSlash)
                : null}
          </View>
        }
        onPress={p && !you && v.inVoice ? () => onPerson(m.userId) : undefined}
      />
    );
  };
  return (
    <Sheet
      open
      grouped
      onClose={onClose}
      title={t('mobile.room.people')}
      description={
        v.hasVoice
          ? t('mobile.room.peopleCount', { count: members.length, voice: talking.length })
          : t('room.present.title', { count: members.length })
      }
    >
      {talking.length > 0 ? (
        <Group title={t('mobile.voice.voiceOnly')} leadingSize={36}>
          {talking.map(row)}
        </Group>
      ) : null}
      {others.length > 0 ? (
        <Group
          title={talking.length > 0 ? t('mobile.room.othersHere') : undefined}
          leadingSize={36}
        >
          {others.map(row)}
        </Group>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  icons: { flexDirection: 'row', gap: 8 },
});
