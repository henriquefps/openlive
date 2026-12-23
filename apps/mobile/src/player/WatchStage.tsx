// SPDX-License-Identifier: AGPL-3.0-only
import { VIDEO_SCREENS } from '@openlive/client';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as NavigationBar from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  CellSignalLow,
  CornersIn,
  CornersOut,
  GearSix,
  SpeakerHigh,
  SpeakerSlash,
  X,
} from 'phosphor-react-native';
import { type ReactNode, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BackHandler,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { IconButton } from '../components/ui/index.ts';
import { font, radius } from '../theme.ts';
import { VolumeSlider } from '../voice/ui/VolumeSlider.tsx';
import { useVideoTheme, VIDEO } from './colors.ts';
import type { WatchSnapshot } from './controller.ts';
import { useVolume, type WatchSession } from './host.ts';
import {
  deviceRotation,
  INITIAL_ROTATION,
  needsSettle,
  rotationReducer,
  SETTLE_MS,
  SETTLE_ROTATION,
  TOGGLE_ROTATION,
} from './rotation.ts';
import { type RnSource, videoUrl } from './rtc.ts';
import { askingUntil } from './view.ts';
import { useVideoRect } from './useVideoRect.ts';
import { StateOverlay } from './StateOverlay.tsx';

const CONTROLS_MS = 4000;
const CONTAIN = 'contain';
const COVER = 'cover';
const NO_TOUCH = 'none';
const PASS_TOUCH = 'box-none';
const LIGHT = 'light';
const KEEP_AWAKE = 'openlive-player';

/**
 * The video of the stream being watched, with its controls and its states inside, and what the
 * phone does around it while it is on screen: the screen stays on, turning the phone (or the
 * button) goes to landscape and back, and the system bars hide there. The watch itself is the
 * app's (host.ts); the room decides the size of this box and what sits around it.
 */
export function WatchStage({
  session,
  snapshot,
  width,
  height,
  landscape,
  edges,
  preview,
  top,
  voice,
  note,
  bare = false,
  onStateHeight,
  onBack,
  onStop,
  onClose,
  onQuality,
}: {
  session: WatchSession;
  snapshot: WatchSnapshot<RnSource>;
  width: number;
  height: number;
  landscape: boolean;
  /** Room kept clear of the camera cutout and the gesture area, around the controls. */
  edges: { top: number; bottom: number; left: number; right: number };
  /** The stream's last thumbnail, behind the states that wait for the video. */
  preview: ImageSourcePropType | null;
  /** Landscape: the streamer, the other streams and the chat, left of the X. */
  top?: ReactNode;
  /** Landscape: the voice controls, left of the quality. */
  voice?: ReactNode;
  /** Landscape: what is wrong with the voice, above its controls. */
  note?: ReactNode;
  /** While typing next to it: the picture alone until it is tapped. */
  bare?: boolean;
  onStateHeight: (height: number) => void;
  onBack: () => void;
  /** The X: the room asks first when stopping costs something. */
  onStop: () => void;
  /** Stops without asking: an ended stream, "Stop watching" as the answer to "Still watching?". */
  onClose: () => void;
  onQuality: () => void;
}) {
  const { t } = useTranslation();
  const { controller } = session;
  const volume = useVolume(session);
  const theme = useVideoTheme();
  const [box, onBox] = useVideoRect(session);
  const toggleLandscape = useRotation(landscape);
  const [controls, setControls] = useState(true);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reveal = useCallback(() => {
    setControls(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setControls(false), CONTROLS_MS);
  }, []);
  useEffect(() => {
    hide.current = setTimeout(() => setControls(false), CONTROLS_MS);
    return () => {
      if (hide.current) clearTimeout(hide.current);
    };
  }, []);

  // Starting to type puts the controls away; a tap still brings them back.
  const [wasBare, setWasBare] = useState(bare);
  if (bare !== wasBare) {
    setWasBare(bare);
    if (bare) setControls(false);
  }

  const { source, screen } = snapshot;
  const visible = source !== null && snapshot.presence === 'foreground';
  // The screen stays on while a stream is on it.
  useEffect(() => {
    if (!visible) return;
    void activateKeepAwakeAsync(KEEP_AWAKE);
    return () => void deactivateKeepAwake(KEEP_AWAKE);
  }, [visible]);

  // Back answers "Still watching?" (someone is there); in landscape it returns to portrait.
  // Otherwise it is the room's.
  const asking = askingUntil(snapshot) !== null;
  useEffect(() => {
    if (!asking && !landscape) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (asking) controller.confirmWatching();
      else toggleLandscape();
      return true;
    });
    return () => sub.remove();
  }, [asking, landscape, controller, toggleLandscape]);

  const name = snapshot.ownerName ?? t('player.someone');
  const showVideo = source !== null && VIDEO_SCREENS.has(screen);
  const picture = source !== null && (showVideo || screen === 'reconnecting');
  const waiting = screen === 'connecting' || screen === 'reconnecting';
  const backdrop = !picture && (waiting || snapshot.presence === 'released') ? preview : null;
  const state = !showVideo || asking;
  // The question and the offer have their own buttons for leaving.
  const corners = state ? !asking && snapshot.access?.kind !== 'offer' : controls;
  const muted = volume.muted || volume.volume === 0;

  return (
    <View ref={box} onLayout={onBox} style={{ width, height, backgroundColor: VIDEO.background }}>
      <StatusBar hidden={landscape} style={LIGHT} />
      {picture && source ? (
        <RTCView
          streamURL={videoUrl(source) ?? ''}
          objectFit={CONTAIN}
          style={StyleSheet.absoluteFill}
        />
      ) : backdrop ? (
        <Image
          source={backdrop}
          resizeMode={COVER}
          style={StyleSheet.absoluteFill}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={reveal}
        accessibilityLabel={t('player.label', { name })}
      />
      {state ? (
        <StateOverlay
          snapshot={snapshot}
          controller={controller}
          overPicture={picture || backdrop !== null}
          onHeight={onStateHeight}
          onClose={onClose}
        />
      ) : corners ? (
        <View style={[StyleSheet.absoluteFill, styles.dim]} pointerEvents={NO_TOUCH} />
      ) : snapshot.unstable ? (
        <View
          style={[styles.pill, { left: edges.left + 8, bottom: edges.bottom + 8 }]}
          pointerEvents={NO_TOUCH}
        >
          <CellSignalLow size={16} weight="fill" color={VIDEO.foreground} />
          <Text style={styles.pillText}>{t('mobile.player.unstable')}</Text>
        </View>
      ) : landscape && !top ? (
        <View
          style={[styles.pill, { left: edges.left + 4, top: edges.top + 8 }]}
          pointerEvents={NO_TOUCH}
        >
          <View style={[styles.dot, { backgroundColor: theme.live }]} />
          <Text style={styles.pillText}>{t('mobile.space.live')}</Text>
        </View>
      ) : null}

      {corners ? (
        <View
          style={[styles.row, { top: edges.top, left: edges.left, right: edges.right }]}
          pointerEvents={PASS_TOUCH}
        >
          {landscape ? null : (
            <IconButton
              icon={ArrowLeft}
              label={t('common.back')}
              color={VIDEO.foreground}
              onPress={onBack}
            />
          )}
          {top ?? <View style={styles.spacer} pointerEvents={NO_TOUCH} />}
          <IconButton
            icon={X}
            label={t('player.stillWatching.stop')}
            color={VIDEO.foreground}
            onPress={onStop}
          />
        </View>
      ) : null}
      {note && (state || corners) ? (
        <View
          style={[styles.note, { bottom: edges.bottom + 52, right: edges.right }]}
          pointerEvents={PASS_TOUCH}
        >
          {note}
        </View>
      ) : null}
      {(state ? landscape : corners) ? (
        <View
          style={[styles.row, { bottom: edges.bottom, left: edges.left, right: edges.right }]}
          pointerEvents={PASS_TOUCH}
          onTouchStart={reveal}
        >
          {state ? null : (
            <>
              <IconButton
                icon={muted ? SpeakerSlash : SpeakerHigh}
                label={t(muted ? 'mobile.player.unmute' : 'mobile.player.mute')}
                color={VIDEO.foreground}
                onPress={() =>
                  // From 0 there is nothing to hear: unmuting goes back to full.
                  session.setVolume({ volume: volume.volume || 1, muted: !muted })
                }
              />
              <View style={styles.slider}>
                <VolumeSlider
                  onVideo
                  value={volume.muted ? 0 : Math.round(volume.volume * 100)}
                  max={100}
                  step={5}
                  label={t('player.volume')}
                  onChange={(value) => {
                    reveal();
                    session.setVolume({ volume: value / 100, muted: false });
                  }}
                />
              </View>
            </>
          )}
          <View style={styles.spacer} pointerEvents={NO_TOUCH} />
          {voice}
          {voice ? <View style={styles.rule} /> : null}
          {state ? null : (
            <IconButton
              icon={GearSix}
              label={t('mobile.player.qualityAndStats')}
              color={VIDEO.foreground}
              onPress={onQuality}
            />
          )}
          <IconButton
            icon={landscape ? CornersIn : CornersOut}
            label={t(landscape ? 'mobile.player.portrait' : 'mobile.player.landscape')}
            color={VIDEO.foreground}
            onPress={toggleLandscape}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The phone's turn is followed while the video is on screen (landscape is full screen); the button
 * is a manual choice that wins (rotation.ts). Leaving always goes back to portrait.
 */
function useRotation(landscape: boolean): () => void {
  const [rotation, rotate] = useReducer(rotationReducer, INITIAL_ROTATION);
  useEffect(() => {
    const sub = ScreenOrientation.addOrientationChangeListener((event) =>
      rotate(deviceRotation(event.orientationInfo.orientation)),
    );
    return () => ScreenOrientation.removeOrientationChangeListener(sub);
  }, []);
  useEffect(() => {
    const lock =
      rotation.lock === 'landscape'
        ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE)
        : rotation.lock === 'portrait'
          ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
          : // Unlocked: the system's auto-rotate setting decides.
            ScreenOrientation.unlockAsync();
    void lock.catch(() => undefined);
  }, [rotation.lock]);
  useEffect(() => {
    if (!needsSettle(rotation)) return;
    const timer = setTimeout(() => rotate(SETTLE_ROTATION), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [rotation]);
  useEffect(
    () => () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
        () => undefined,
      );
      void NavigationBar.setVisibilityAsync('visible').catch(() => undefined);
    },
    [],
  );
  // Full screen: the system bars go too (the status bar is the StatusBar above).
  useEffect(() => {
    void NavigationBar.setVisibilityAsync(landscape ? 'hidden' : 'visible').catch(() => undefined);
  }, [landscape]);
  return useCallback(() => rotate(TOGGLE_ROTATION), []);
}

const styles = StyleSheet.create({
  dim: { backgroundColor: VIDEO.dim },
  row: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  spacer: { flex: 1 },
  note: { position: 'absolute', maxWidth: 420 },
  slider: { width: 120 },
  rule: { width: 1, height: 24, backgroundColor: VIDEO.rule, marginHorizontal: 6 },
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 26,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: VIDEO.scrim,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { color: VIDEO.foreground, fontFamily: font.medium, fontSize: 12 },
});
