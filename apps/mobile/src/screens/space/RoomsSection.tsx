// SPDX-License-Identifier: AGPL-3.0-only
import { type Space, unreadLabel } from '@openlive/client';
import type { RoomCapabilities } from '@openlive/protocol';
import type { TFunction } from 'i18next';
import {
  Broadcast,
  ChatCircle,
  DoorOpen,
  Lightning,
  Lock,
  SpeakerHigh,
} from 'phosphor-react-native';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { OfflineHint } from '../../components/OfflineHint.tsx';
import { Avatar, Badge, Banner } from '../../components/ui.tsx';
import {
  ChoiceRow,
  EmptyState,
  Group,
  ListRow,
  Skeleton,
  SwitchRow,
} from '../../components/ui/index.ts';
import { useApi, useSpacePresence } from '../../hooks.ts';
import {
  aboveCeiling,
  CAPABILITIES,
  type Template,
  TEMPLATE_IDS,
  TEMPLATES,
  toggle,
} from '../../lib/capabilities.ts';
import {
  busyFirst,
  namesWithMore,
  type RoomRow,
  roomRows,
  streamerNames,
} from '../../lib/presence.ts';
import { formatRemaining, openRooms, quickCode } from '../../lib/space-view.ts';
import { useRooms, useUnread } from '../../queries.ts';
import { useTheme } from '../../theme.ts';
import { QueryFailure, useNow } from './shared.tsx';

/** How many people a room row names, or shows, before "+N more". */
const PEOPLE = 3;

/**
 * Rooms: fixed rooms and open quick rooms with who is in voice, who streams (the space socket,
 * live) and unread chat. Live rooms first.
 */
export function RoomsSection({
  origin,
  space,
  refreshKey,
  onOpenRoom,
}: {
  origin: string;
  space: Space;
  /** Changes when a room was closed, so the unread counts are fetched again. */
  refreshKey: number;
  onOpenRoom: (roomId: string, roomName: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const api = useApi(origin);
  const presence = useSpacePresence(api, origin, space.id);
  const rooms = useRooms(origin, space.id);
  // Unread counts are a separate call: a failure there must not hide the rooms.
  const unread = useUnread(origin, space.id);
  const now = useNow(30_000);

  const refetchUnread = unread.refetch;
  useEffect(() => {
    if (refreshKey > 0) void refetchUnread();
  }, [refreshKey, refetchUnread]);

  const rows = useMemo(
    () =>
      rooms.data
        ? busyFirst(roomRows(openRooms(rooms.data, now), presence.rooms, unread.data ?? {}))
        : [],
    [rooms.data, presence.rooms, unread.data, now],
  );
  const fixed = rows.filter((r) => r.room.kind === 'fixed');
  const quick = rows.filter((r) => r.room.kind === 'quick');
  const list = (group: readonly RoomRow[]) =>
    group.map((row) => (
      <RoomListRow
        key={row.room.id}
        row={row}
        now={now}
        onPress={() => onOpenRoom(row.room.id, row.room.name)}
      />
    ));

  // An error only replaces the rooms when there is nothing saved to show.
  const failed = rooms.data === undefined && rooms.isError ? rooms.error : null;
  return (
    <>
      <OfflineHint hasData />
      {presence.status === 'reconnecting' ? (
        <Banner>{t('mobile.space.reconnecting')}</Banner>
      ) : null}
      {presence.status === 'ended' ? (
        <Banner tone="muted">{t('mobile.space.presenceEnded')}</Banner>
      ) : null}
      {failed ? <QueryFailure error={failed} onRetry={() => void rooms.refetch()} /> : null}
      {rooms.isPending && rooms.fetchStatus !== 'paused' ? <Skeleton height={160} /> : null}
      {rooms.data !== undefined ? (
        fixed.length === 0 ? (
          <EmptyState
            icon={<DoorOpen size={22} color={colors.mutedForeground} />}
            title={t('space.rooms.emptyFixed.title')}
            description={t('space.rooms.emptyFixed.description')}
          />
        ) : (
          <Group title={t('space.rooms.fixed')}>{list(fixed)}</Group>
        )
      ) : null}
      {quick.length > 0 ? <Group title={t('space.rooms.quick')}>{list(quick)}</Group> : null}
    </>
  );
}

function RoomListRow({ row, now, onPress }: { row: RoomRow; now: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { room, voice, live } = row;
  const isQuick = room.kind === 'quick';
  const restricted = room.visibility === 'restricted';
  const streamers = namesWithMore(streamerNames(live), PEOPLE);
  const icon = isQuick
    ? Lightning
    : live.length > 0
      ? Broadcast
      : voice.length > 0
        ? SpeakerHigh
        : restricted
          ? Lock
          : ChatCircle;
  const state = [
    ...(live.length > 0
      ? [
          t('mobile.space.streaming', {
            count: live.length,
            names: joinNames(streamers.shown, streamers.more, t('mobile.space.someone'), t),
          }),
        ]
      : []),
    ...(voice.length > 0 ? [t('mobile.space.inVoice', { count: voice.length })] : []),
    ...(isQuick && room.expiresAt !== null
      ? [t('mobile.space.closesIn', { time: formatRemaining(room.expiresAt - now) })]
      : []),
  ];
  if (state.length === 0) state.push(t('mobile.space.quiet'));
  if (restricted) state.push(t('space.rooms.restricted'));
  // A quick room is named after its code unless it was given a name.
  const code = isQuick ? quickCode(room) : null;
  return (
    <ListRow
      icon={icon}
      title={room.name}
      description={[...(code !== null && code !== room.name ? [code] : []), ...state].join('\n')}
      truncate="title"
      trailing={
        <>
          {live.length > 0 ? (
            <Badge tone="live" label={t('mobile.space.live')} />
          ) : voice.length > 0 ? (
            <Faces people={voice.slice(0, PEOPLE)} />
          ) : null}
          {row.unread > 0 ? (
            <View accessibilityLabel={t('chat.unread', { count: row.unread })}>
              <Badge label={unreadLabel(row.unread)} tone="secondary" />
            </View>
          ) : null}
        </>
      }
      chevron
      onPress={onPress}
    />
  );
}

/** The photos of the people in voice, overlapping. A screen reader hears the count and the names. */
function Faces({ people }: { people: RoomRow['voice'] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.faces} accessibilityLabel={people.map((p) => p.displayName).join(', ')}>
      {people.map((person, index) => (
        <View
          key={person.userId}
          style={[styles.face, { borderColor: colors.card }, index > 0 && styles.overlap]}
        >
          <Avatar name={person.displayName} url={person.avatarUrl} size={24} />
        </View>
      ))}
    </View>
  );
}

function joinNames(shown: string[], more: number, fallback: string, t: TFunction): string {
  const list = shown.length > 0 ? shown.join(', ') : fallback;
  return more > 0 ? `${list}, ${t('app.sidebar.morePeople', { count: more })}` : list;
}

/** The web's TemplatePicker: the templates the space allows, and Custom with one switch each. */
export function TemplatePicker({
  template,
  capabilities,
  ceiling,
  onTemplate,
  onCapabilities,
}: {
  template: Template;
  capabilities: RoomCapabilities;
  ceiling: RoomCapabilities;
  onTemplate: (next: Template) => void;
  onCapabilities: (next: RoomCapabilities) => void;
}) {
  const { t } = useTranslation();
  const ids = TEMPLATE_IDS.filter(
    (id) => id === 'custom' || aboveCeiling(TEMPLATES[id], ceiling).length === 0,
  );
  const nothing = !(capabilities.stream || capabilities.voice || capabilities.text);
  return (
    <>
      <Group title={t('capabilities.templates.label')} accessibilityRole="radiogroup">
        {ids.map((id) => (
          <ChoiceRow
            key={id}
            title={t(`capabilities.templates.${id}.label`)}
            description={t(`capabilities.templates.${id}.description`)}
            selected={id === template}
            onSelect={() => onTemplate(id)}
          />
        ))}
      </Group>
      {template === 'custom' ? (
        <Group footnote={nothing ? t('capabilities.atLeastOne') : undefined}>
          {CAPABILITIES.map((key) => (
            <SwitchRow
              key={key}
              title={t(`capabilities.${key}.label`)}
              description={
                ceiling[key] ? t(`capabilities.${key}.description`) : t('capabilities.notAllowed')
              }
              disabled={!ceiling[key]}
              value={capabilities[key]}
              onValueChange={(on) => onCapabilities(toggle(capabilities, key, on))}
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row' },
  face: { borderWidth: 2, borderRadius: 14 },
  overlap: { marginLeft: -10 },
});
