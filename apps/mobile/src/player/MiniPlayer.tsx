// SPDX-License-Identifier: AGPL-3.0-only
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { PhoneDisconnect, SpeakerHigh, SpeakerSlash, X } from 'phosphor-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui.tsx';
import { IconButton } from '../components/ui/index.ts';
import { useApi, useAuthHeaders } from '../hooks.ts';
import { withAlpha } from '../lib/color.ts';
import { thumbnailUrl } from '../lib/room-view.ts';
import { font, useTheme } from '../theme.ts';
import { type ActiveVoice, useActiveVoice } from '../voice/hooks.ts';
import { voiceSessions } from '../voice/host.ts';
import { DockButton, MicButton } from '../voice/ui/VoiceDock.tsx';
import { VIDEO } from './colors.ts';
import type { WatchSnapshot } from './controller.ts';
import { useOfferSeconds, useSecondsLeft } from './countdown.ts';
import {
  roomKey,
  useViewed,
  useVolume,
  useWatchSession,
  useWatchSnapshot,
  watchHost,
  type WatchSession,
} from './host.ts';
import { type RnSource, videoUrl } from './rtc.ts';
import { StopSheet } from './StopSheet.tsx';
import { useVideoRect } from './useVideoRect.ts';
import { askingUntil, showsVideo, stateText, stopCosts, type Translate } from './view.ts';

const BOTTOM = ['bottom'] as const;
const COVER = 'cover';
const KEEP_AWAKE = 'openlive-mini';

export interface RoomPlace {
  origin: string;
  spaceId: string;
  roomId: string;
  roomName: string;
}

/**
 * What goes on outside its room's screen, docked at the bottom of every other one: the stream being
 * watched and the voice, one row each, or one for both when they are in the same room. Each names
 * its room, and a tap goes back there.
 */
export function MiniPlayer({ onOpenRoom }: { onOpenRoom: (room: RoomPlace) => void }) {
  const { colors } = useTheme();
  const viewed = useViewed();
  const session = useWatchSession();
  const snapshot = useWatchSnapshot(session);
  const active = useActiveVoice();
  const place = session?.target;
  const watch =
    session && snapshot && place && viewed !== roomKey(place.origin, place.roomId)
      ? { session, snapshot }
      : null;
  const voice = active && !active.viewed && active.link ? active : null;
  // Voice in the stream's own room: its microphone is in the stream's row.
  const together = watch !== null && voice?.session.roomId === place?.roomId;
  if (!watch && !voice) return null;
  return (
    <SafeAreaView
      edges={BOTTOM}
      style={[styles.dock, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      {watch ? (
        <StreamRow
          {...watch}
          voice={together ? voice : null}
          alone={voice === null}
          onOpenRoom={onOpenRoom}
        />
      ) : null}
      {watch && voice && !together ? (
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
      ) : null}
      {voice && !together ? <VoiceRow active={voice} onOpenRoom={onOpenRoom} /> : null}
    </SafeAreaView>
  );
}

function StreamRow({
  session,
  snapshot,
  voice,
  alone,
  onOpenRoom,
}: {
  session: WatchSession;
  snapshot: WatchSnapshot<RnSource>;
  voice: ActiveVoice | null;
  /** No voice row under it: the stream's sound has a button. */
  alone: boolean;
  onOpenRoom: (room: RoomPlace) => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const volume = useVolume(session);
  const { target, controller } = session;
  const { access } = snapshot;
  const askedUntil = askingUntil(snapshot);
  const name = snapshot.ownerName ?? t('player.someone');
  const where = `${name}, ${target.roomName}`;
  const video = showsVideo(snapshot);
  // As in the room: the screen stays on while a video is on it.
  useEffect(() => {
    if (!video) return;
    void activateKeepAwakeAsync(KEEP_AWAKE);
    return () => void deactivateKeepAwake(KEEP_AWAKE);
  }, [video]);

  const row = {
    onPress: () => onOpenRoom(target),
    label: t('mobile.voice.barRoom', { room: target.roomName }),
  };
  const stop = () => {
    controller.activity();
    if (stopCosts(snapshot)) setAsking(true);
    else watchHost.close();
  };
  const queued = access?.kind === 'full' && access.queue !== null;
  const x = (label: string, onPress: () => void) => (
    <IconButton icon={X} label={label} onPress={onPress} />
  );

  if (askedUntil !== null) {
    return (
      <AskRow
        {...row}
        deadline={askedUntil}
        action={
          <>
            <Button label={t('mobile.player.keep')} onPress={() => controller.confirmWatching()} />
            {x(t('player.stillWatching.stop'), () => watchHost.close())}
          </>
        }
      />
    );
  }
  if (access?.kind === 'offer') {
    return (
      <OfferRow
        {...row}
        expiresAt={access.expiresAt}
        sub={where}
        action={
          <>
            <Button label={t('room.live.watch')} onPress={() => controller.acceptOffer()} />
            {x(t('player.queue.decline'), () => watchHost.close())}
          </>
        }
      />
    );
  }
  const state = stateText(t as Translate, snapshot);
  const queue = access?.kind === 'full' && typeof access.queue === 'object' ? access.queue : null;
  const muted = volume.muted || volume.volume === 0;
  return (
    <>
      <Row
        {...row}
        lead={<Preview session={session} snapshot={snapshot} />}
        title={
          queue
            ? t('mobile.player.inLine', { position: queue.position, length: queue.length })
            : (state?.title ?? name)
        }
        sub={state ? where : target.roomName}
      >
        {queue ? null : voice ? (
          <MicButton round voice={voice.voice} client={voice.session.parts.client} />
        ) : video && alone ? (
          <IconButton
            icon={muted ? SpeakerSlash : SpeakerHigh}
            label={t(muted ? 'mobile.player.unmute' : 'mobile.player.mute')}
            onPress={() => {
              controller.activity();
              session.setVolume({ volume: volume.volume || 1, muted: !muted });
            }}
          />
        ) : null}
        {x(t(queued ? 'player.queue.leave' : 'player.stillWatching.stop'), stop)}
      </Row>
      {asking ? (
        <StopSheet waiting={snapshot.viewers?.queueLength ?? 0} onClose={() => setAsking(false)} />
      ) : null}
    </>
  );
}

function AskRow({
  deadline,
  action,
  ...row
}: {
  deadline: number;
  action: ReactNode;
  label: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const seconds = useSecondsLeft(deadline);
  return (
    <Row
      {...row}
      title={t('player.stillWatching.title')}
      sub={t('mobile.player.stopsIn', { seconds })}
    >
      {action}
    </Row>
  );
}

function OfferRow({
  expiresAt,
  action,
  ...row
}: {
  expiresAt: number;
  action: ReactNode;
  sub: string;
  label: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const seconds = useOfferSeconds(expiresAt);
  return (
    <Row {...row} title={t('mobile.player.slotFree', { seconds })}>
      {action}
    </Row>
  );
}

/** "In voice", with the room's name, mute (or hold to talk) and leave. */
function VoiceRow({
  active,
  onOpenRoom,
}: {
  active: ActiveVoice;
  onOpenRoom: (room: RoomPlace) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { voice, session, link, name } = active;
  if (!link) return null;
  return (
    <Row
      onPress={() =>
        onOpenRoom({
          origin: link.origin,
          spaceId: link.spaceId,
          roomId: session.roomId,
          roomName: link.roomName,
        })
      }
      label={t('mobile.voice.barRoom', { room: name })}
      lead={
        <View style={[styles.disc, { backgroundColor: withAlpha(colors.primary, 0.14) }]}>
          <SpeakerHigh size={20} color={colors.primary} />
        </View>
      }
      title={name}
      sub={t(voice.phase === 'joined' ? 'mobile.voice.youAreIn' : 'voice.session.connecting')}
    >
      <MicButton round voice={voice} client={session.parts.client} />
      <DockButton
        icon={PhoneDisconnect}
        weight="fill"
        label={t('mobile.voice.leaveVoice')}
        leave
        onPress={() => voiceSessions.leave()}
      />
    </Row>
  );
}

/** The stream small: the video, or its last preview while there is none. */
function Preview({
  session,
  snapshot,
}: {
  session: WatchSession;
  snapshot: WatchSnapshot<RnSource>;
}) {
  const { origin } = session.target;
  const headers = useAuthHeaders(useApi(origin));
  const { source, stream } = snapshot;
  const [box, onBox] = useVideoRect(session);
  return (
    <View ref={box} onLayout={onBox} style={styles.preview}>
      {source && (showsVideo(snapshot) || snapshot.screen === 'reconnecting') ? (
        <RTCView
          streamURL={videoUrl(source) ?? ''}
          objectFit={COVER}
          style={StyleSheet.absoluteFill}
        />
      ) : stream?.thumbnailAt && headers ? (
        <Image
          source={{ uri: thumbnailUrl(origin, stream.streamId, stream.thumbnailAt), headers }}
          resizeMode={COVER}
          style={[StyleSheet.absoluteFill, styles.dim]}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
}

function Row({
  lead,
  title,
  sub,
  label,
  onPress,
  children,
}: {
  lead?: ReactNode;
  title: string;
  sub: string;
  /** Where a tap goes, for screen readers. */
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {lead}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${sub}. ${label}`}
        onPress={onPress}
        style={styles.text}
      >
        <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.sub, { color: colors.mutedForeground }]} numberOfLines={1}>
          {sub}
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { borderTopWidth: 1 },
  rule: { height: 1, marginHorizontal: 12 },
  row: {
    minHeight: 72,
    paddingVertical: 4,
    paddingLeft: 12,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: { flex: 1, minHeight: 48, justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  sub: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  preview: {
    width: 96,
    height: 54,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: VIDEO.background,
  },
  dim: { opacity: 0.6 },
  disc: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
