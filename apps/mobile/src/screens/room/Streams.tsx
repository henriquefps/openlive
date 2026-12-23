// SPDX-License-Identifier: AGPL-3.0-only
import { Broadcast, Play, Users } from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  type ImageURISource,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Avatar, Button } from '../../components/ui.tsx';
import { Group, ListRow, Sheet } from '../../components/ui/index.ts';
import { type StreamCard, streamFull, thumbnailUrl } from '../../lib/room-view.ts';
import { useVideoTheme, VIDEO } from '../../player/colors.ts';
import { font, radius, useTheme } from '../../theme.ts';

// The live streams of the room: the first one large with its preview, the others in a row that
// scrolls sideways, and the sheet to switch while watching.

const COVER = 'cover';
/** The width of the card of another live stream, at the usual text size. */
const CARD = 264;

/** Where a server's previews load from: they need the app token. */
export interface PreviewSource {
  origin: string;
  headers: Record<string, string> | null;
}

export function previewOf(
  card: Pick<StreamCard, 'streamId' | 'thumbnailAt'> | undefined,
  { origin, headers }: PreviewSource,
): ImageURISource | null {
  if (!card || card.thumbnailAt === null || !headers) return null;
  return { uri: thumbnailUrl(origin, card.streamId, card.thumbnailAt), headers };
}

/** The stream's last picture; black until there is one. */
function Preview({
  source,
  width,
  height,
  rounded,
}: {
  source: ImageURISource | null;
  width: number;
  height: number;
  rounded: number;
}) {
  const [broken, setBroken] = useState<string | undefined>();
  // A new picture every so often: the last one stays under it until it has loaded.
  const [loaded, setLoaded] = useState<ImageURISource | null>(null);
  const next = source && source.uri !== broken ? source : null;
  return (
    <View
      style={{
        width,
        height,
        borderRadius: rounded,
        overflow: 'hidden',
        backgroundColor: VIDEO.background,
      }}
    >
      {[loaded, next?.uri === loaded?.uri ? null : next].map((image) =>
        image ? (
          <Image
            key={image.uri}
            source={image}
            style={StyleSheet.absoluteFill}
            resizeMode={COVER}
            onLoad={() => setLoaded(image)}
            onError={() => setBroken(image.uri)}
            accessibilityIgnoresInvertColors
          />
        ) : null,
      )}
    </View>
  );
}

/** The room's first live stream, not watched yet: its preview, who streams, and Watch. */
export function StreamHero({
  card,
  previews,
  width,
  height,
  onWatch,
}: {
  card: StreamCard;
  previews: PreviewSource;
  width: number;
  /** Of the picture: it gives way when the messages have no room. */
  height: number;
  onWatch: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const video = useVideoTheme();
  const { fontScale } = useWindowDimensions();
  const name = card.streamer ?? t('mobile.space.someone');
  const streaming = t('room.live.streaming', { name });
  return (
    <View style={styles.hero}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('room.live.watch')}: ${streaming}`}
        onPress={onWatch}
      >
        <Preview
          source={previewOf(card, previews)}
          width={width - 16}
          height={height}
          rounded={radius.card}
        />
        <View style={[styles.pill, styles.left]}>
          <View style={[styles.dot, { backgroundColor: card.paused ? VIDEO.muted : video.live }]} />
          <Text style={styles.pillText}>
            {t(card.paused ? 'mobile.room.paused' : 'mobile.space.live')}
          </Text>
        </View>
        <View style={[styles.pill, styles.right]}>
          <Users size={14} color={VIDEO.foreground} />
          <Text style={styles.pillText}>
            {t('mobile.room.slots', { used: card.viewers, limit: card.viewerLimit })}
          </Text>
        </View>
      </Pressable>
      <View style={styles.heroRow}>
        <Avatar name={name} url={card.streamerAvatar} size={36} />
        <View style={styles.grow}>
          <Text
            style={[styles.name, { color: colors.foreground }]}
            numberOfLines={fontScale > 1.15 ? 2 : 1}
          >
            {streaming}
          </Text>
          <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
            {[card.source, t(`presets.${card.preset}`), card.browser ? t('stream.browser') : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Button
          label={t('room.live.watch')}
          icon={<Play size={18} weight="fill" color={colors.primaryForeground} />}
          onPress={onWatch}
        />
      </View>
    </View>
  );
}

/** The other live streams, before watching: one row however many there are. */
export function MoreStreams({
  cards,
  previews,
  onWatch,
}: {
  cards: readonly StreamCard[];
  previews: PreviewSource;
  onWatch: (card: StreamCard) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Wider with large text, so that the names still fit beside the picture.
  const cardWidth = Math.min(CARD * Math.max(1, fontScale), width - 16);
  return (
    <ScrollView
      horizontal
      style={styles.more}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.moreRow}
    >
      {cards.map((card) => {
        const name = card.streamer ?? t('mobile.space.someone');
        return (
          <Pressable
            key={card.streamId}
            accessibilityRole="button"
            accessibilityLabel={`${t('room.live.watch')}: ${t('room.live.streaming', { name })}`}
            onPress={() => onWatch(card)}
            style={({ pressed }) => [
              styles.card,
              { width: cardWidth },
              { backgroundColor: colors.card, borderColor: colors.border },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Preview source={previewOf(card, previews)} width={80} height={45} rounded={8} />
            <View style={styles.grow}>
              <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
                {t('mobile.room.slots', { used: card.viewers, limit: card.viewerLimit })}
              </Text>
            </View>
            <Text style={[styles.action, { color: colors.foreground }]}>
              {t('room.live.watch')}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Nobody is live: one line, so the chat gets the space. */
export function NobodyLive({ online }: { online: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.nobody}>
      <View style={[styles.disc, { backgroundColor: colors.muted }]}>
        <Broadcast size={22} color={colors.mutedForeground} />
      </View>
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.foreground }]}>{t('room.empty.title')}</Text>
        {online ? (
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {t('room.empty.description')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** "2 more": the other live streams, while watching one. */
export function MoreButton({
  count,
  onVideo = false,
  onPress,
}: {
  count: number;
  onVideo?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const color = onVideo ? VIDEO.foreground : colors.foreground;
  // With large text the word would leave no room for the streamer's name beside it.
  const short = useWindowDimensions().fontScale > 1.3;
  if (count === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('mobile.room.moreLiveA11y', { count })}
      onPress={onPress}
      style={({ pressed }) => [
        styles.moreButton,
        onVideo
          ? { backgroundColor: VIDEO.scrim, borderColor: 'transparent' }
          : { backgroundColor: colors.card, borderColor: colors.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Broadcast size={18} color={color} />
      <Text style={[styles.action, { color }]}>
        {short ? count : t('mobile.room.moreLive', { count })}
      </Text>
    </Pressable>
  );
}

/**
 * Switching stream: every live one with its slots, so a full one shows before this one is given
 * up. Going to a full stream asks first, because it means waiting in line.
 */
export function StreamsSheet({
  cards,
  previews,
  current,
  roomName,
  onSwitch,
  onClose,
}: {
  cards: readonly StreamCard[];
  previews: PreviewSource;
  /** The stream being watched. */
  current: string;
  roomName: string;
  onSwitch: (streamId: string, joinQueue: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [asking, setAsking] = useState<string | null>(null);
  const nameOf = (card: StreamCard | undefined) => card?.streamer ?? t('mobile.space.someone');
  const target = cards.find((c) => c.streamId === asking);
  if (target) {
    return (
      <Sheet
        open
        grouped
        onClose={onClose}
        onBack={() => setAsking(null)}
        title={t('mobile.room.queueTitle', { name: nameOf(target) })}
      >
        <Text style={[styles.body, { color: colors.foreground }]}>
          {t('mobile.room.queueBody', {
            name: nameOf(cards.find((c) => c.streamId === current)),
          })}
        </Text>
        <View style={styles.confirm}>
          <Button label={t('player.stillWatching.continue')} variant="outline" onPress={onClose} />
          <Button label={t('player.queue.join')} onPress={() => onSwitch(target.streamId, true)} />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet
      open
      grouped
      onClose={onClose}
      title={t('mobile.room.liveIn', { room: roomName })}
      description={t('mobile.room.switchHint')}
    >
      <Group leadingSize={80}>
        {cards.map((card) => {
          const watching = card.streamId === current;
          const full = streamFull(card);
          return (
            <ListRow
              key={card.streamId}
              leading={
                <Preview source={previewOf(card, previews)} width={80} height={45} rounded={8} />
              }
              title={nameOf(card)}
              description={
                full && !watching
                  ? card.waiting > 0
                    ? t('mobile.room.fullWaiting', { count: card.waiting })
                    : t('mobile.room.full')
                  : t('mobile.player.slots', { used: card.viewers, limit: card.viewerLimit })
              }
              trailing={
                <Text
                  style={[styles.action, { color: watching ? colors.primary : colors.foreground }]}
                >
                  {t(
                    watching
                      ? 'mobile.room.watching'
                      : full
                        ? 'mobile.room.queue'
                        : 'room.live.watch',
                  )}
                </Text>
              }
              onPress={
                watching
                  ? undefined
                  : full
                    ? () => setAsking(card.streamId)
                    : () => onSwitch(card.streamId, false)
              }
            />
          );
        })}
      </Group>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 8 },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 12,
  },
  grow: { flex: 1 },
  name: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  action: { fontFamily: font.medium, fontSize: 14 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  pill: {
    position: 'absolute',
    top: 8,
    minHeight: 26,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VIDEO.scrim,
  },
  left: { left: 8 },
  right: { right: 8 },
  pillText: { color: VIDEO.foreground, fontFamily: font.medium, fontSize: 12 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  more: { flexGrow: 0 },
  moreRow: { gap: 6, paddingHorizontal: 8, paddingBottom: 8 },
  card: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 7,
    paddingRight: 14,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  nobody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
  },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});
