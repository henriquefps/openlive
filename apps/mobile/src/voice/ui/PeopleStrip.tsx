// SPDX-License-Identifier: AGPL-3.0-only
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Avatar } from '../../components/ui.tsx';
import { font, useTheme } from '../../theme.ts';
import type { RoomVoice } from '../hooks.ts';
import { peopleOrder, speakerOffScreen } from '../view.ts';
import { COMPACT, PersonTile } from './CallStage.tsx';

const GAP = 6;
const PADDING = 8;
const TILE = { width: 80, height: 60 };
const PHOTO = { width: 76, height: 60 };
/** Someone's camera shown large: the strip grows, the video above keeps its size. */
const LARGE = { width: 270, height: 152 };
const FACE = 32;
const FACE_BOX = FACE + 6;
/** The width of the photo of someone speaking out of sight. */
const SPEAKER = 58;

/** Someone's name as a tile shows it: the first name only. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function usePeople(v: RoomVoice) {
  const { t } = useTranslation();
  const selfId = v.room.voice.selfId ?? '';
  const trackOf = (userId: string) =>
    v.hasCamera ? (userId === selfId ? v.camera.preview : (v.camera.remote[userId] ?? null)) : null;
  return peopleOrder(v.room.voice.participants, selfId, (id) => trackOf(id) !== null).map((p) => {
    const member = v.room.members.find((m) => m.userId === p.userId);
    return {
      participant: p,
      id: p.userId,
      self: p.userId === selfId,
      name: member?.displayName ?? t('mobile.voice.someone'),
      url: member?.avatarUrl,
      track: trackOf(p.userId),
      speaking: v.voice.speaking[p.userId] === true,
    };
  });
}

/**
 * The people in voice in one row that scrolls sideways: you first, then cameras, then photos. If
 * the one speaking is out of sight, their photo waits at the right edge; a tap scrolls there.
 */
export function PeopleStrip({
  v,
  background,
  onPerson,
}: {
  v: RoomVoice;
  /** What the strip sits on, for the fade at its edge. */
  background: string;
  onPerson: (userId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const people = usePeople(v);
  const enlarged = v.camera.enlarged;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [offset, setOffset] = useState(0);
  const [width, setWidth] = useState(0);
  // The large one leads, so it is never off screen when it opens.
  const ordered = [...people].sort((a, b) => Number(b.id === enlarged) - Number(a.id === enlarged));
  const tiles: { id: string; x: number; width: number; box: typeof TILE }[] = [];
  for (const p of ordered) {
    const last = tiles.at(-1);
    const box = p.id === enlarged && p.track ? LARGE : p.track ? TILE : PHOTO;
    tiles.push({
      id: p.id,
      x: last ? last.x + last.width + GAP : PADDING,
      width: box.width,
      box,
    });
  }
  const selfId = v.room.voice.selfId ?? '';
  const hidden = width ? speakerOffScreen(tiles, v.voice.speaking, selfId, offset, width) : null;
  const speaker = ordered.find((p) => p.id === hidden);
  const showSpeaker = () => {
    const tile = tiles.find((x) => x.id === hidden);
    if (tile) scroll.current?.scrollTo({ x: tile.x - (width - tile.width) / 2, animated: true });
  };
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={100}
        onScroll={(e) => setOffset(e.nativeEvent.contentOffset.x)}
        // Scrolled to the end, the last person is not left under the speaker's photo.
        contentContainerStyle={[styles.strip, speaker && { paddingRight: SPEAKER }]}
      >
        {ordered.map((p, i) => (
          <PersonTile
            key={p.id}
            participant={p.participant}
            name={p.self ? t('mobile.voice.you') : firstName(p.name)}
            avatarName={p.name}
            avatarUrl={p.url}
            track={p.track}
            mirror={p.self && v.camera.facing === 'user'}
            speaking={p.speaking}
            box={tiles[i]?.box ?? PHOTO}
            variant={COMPACT}
            onPress={
              p.self
                ? undefined
                : p.id === enlarged
                  ? () => v.session.parts.camera.enlarge(null)
                  : () => onPerson(p.id)
            }
          />
        ))}
      </ScrollView>
      {speaker ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('mobile.voice.showSpeaker', { name: speaker.name })}
          onPress={showSpeaker}
          style={[styles.speaker, { backgroundColor: background }]}
        >
          <View style={[styles.ring, { borderColor: colors.primary }]}>
            <Avatar name={speaker.name} url={speaker.url} size={36} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The strip where there is no height for it: a row of photos that opens the list of people. */
export function PeoplePhotos({ v, onOpen }: { v: RoomVoice; onOpen: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const people = usePeople(v);
  // The speaker is never the one left out.
  const fits = Math.max(1, Math.floor((width - 64) / (FACE_BOX + PADDING)));
  const last = people.findIndex((p, i) => i >= fits && p.speaking);
  const shown = people.slice(0, fits);
  const speaker = people[last];
  if (speaker) shown[fits - 1] = speaker;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('mobile.room.people')}, ${t('voice.inVoice', { count: people.length })}`}
      onPress={onOpen}
      style={styles.photos}
    >
      {shown.map((p) => (
        <View
          key={p.id}
          style={[styles.photo, { borderColor: p.speaking ? colors.primary : 'transparent' }]}
        >
          <Avatar name={p.name} url={p.url} size={FACE} />
        </View>
      ))}
      <Text style={[styles.count, { color: colors.mutedForeground }]}>{people.length}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { gap: GAP, paddingHorizontal: PADDING, paddingBottom: PADDING },
  speaker: {
    position: 'absolute',
    right: 0,
    top: 0,
    height: 60,
    width: SPEAKER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { borderWidth: 2, borderRadius: 21, padding: 1 },
  photos: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: PADDING,
    paddingHorizontal: 12,
  },
  photo: { borderWidth: 2, borderRadius: FACE_BOX / 2, padding: 1 },
  count: { flex: 1, textAlign: 'right', fontFamily: font.regular, fontSize: 13 },
});
