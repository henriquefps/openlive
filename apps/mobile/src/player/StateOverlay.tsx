// SPDX-License-Identifier: AGPL-3.0-only
import type { ScreenKind } from '@openlive/client';
import {
  ArrowCircleUp,
  Eye,
  EyeSlash,
  HourglassMedium,
  type Icon,
  Lock,
  Pause,
  Plugs,
  StopCircle,
  Users,
} from 'phosphor-react-native';
import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { font, radius } from '../theme.ts';
import { useVideoTheme, VIDEO } from './colors.ts';
import type { WatchController, WatchSnapshot } from './controller.ts';
import type { RnSource } from './rtc.ts';
import { OFFER_MS, useOfferSeconds, useSecondsLeft } from './countdown.ts';
import { askingUntil, DEAD_ENDS, stateText, type Translate } from './view.ts';

const LARGE = 'large';
const ICON: Partial<Record<ScreenKind, Icon>> = {
  paused: Pause,
  curtain: EyeSlash,
  ended: StopCircle,
  noPermission: Lock,
  roomExpired: HourglassMedium,
  helperOffline: Plugs,
  helperOutdated: ArrowCircleUp,
  full: Users,
};

/**
 * What shows inside the video area while there is no picture to show, or over it: every state of
 * the watch has words of its own, so the chat and the voice below keep working meanwhile. The room
 * gives the area the height the words need (`onHeight`).
 */
export function StateOverlay({
  snapshot,
  controller,
  overPicture,
  onHeight,
  onClose,
}: {
  snapshot: WatchSnapshot<RnSource>;
  controller: WatchController<RnSource>;
  /** The last picture or the preview is behind: dimmed, not hidden. */
  overPicture: boolean;
  onHeight: (height: number) => void;
  onClose: () => void;
}) {
  useEffect(() => () => onHeight(0), [onHeight]);
  return (
    <ScrollView
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: overPicture ? VIDEO.state : VIDEO.background },
      ]}
      contentContainerStyle={styles.scroll}
    >
      <View
        accessibilityLiveRegion="polite"
        style={styles.content}
        onLayout={(e) => onHeight(Math.ceil(e.nativeEvent.layout.height))}
      >
        <StateContent snapshot={snapshot} controller={controller} onClose={onClose} />
      </View>
    </ScrollView>
  );
}

function StateContent({
  snapshot,
  controller,
  onClose,
}: {
  snapshot: WatchSnapshot<RnSource>;
  controller: WatchController<RnSource>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { screen, access } = snapshot;
  const asking = askingUntil(snapshot);
  if (asking !== null)
    return (
      <StillWatching
        deadline={asking}
        onContinue={() => controller.confirmWatching()}
        onStop={onClose}
      />
    );
  if (access?.kind === 'offer' && screen === 'full')
    return <Offer expiresAt={access.expiresAt} controller={controller} />;
  const state = stateText(t as Translate, snapshot);
  if (!state) return null;
  if (snapshot.presence === 'released') return <Message {...state} />;
  if (screen !== 'full')
    return (
      <Message icon={ICON[screen]} {...state}>
        {DEAD_ENDS.has(screen) ? <VideoButton label={t('player.close')} onPress={onClose} /> : null}
      </Message>
    );
  const queue = access?.kind === 'full' ? access.queue : null;
  if (queue === 'joining') return <Message {...state} />;
  return queue ? (
    <Message icon={HourglassMedium} {...state}>
      <VideoButton label={t('player.queue.leave')} onPress={() => controller.leaveQueue()} />
    </Message>
  ) : (
    <Message icon={Users} {...state}>
      <VideoButton primary label={t('player.queue.join')} onPress={() => controller.joinQueue()} />
    </Message>
  );
}

/** Brake 6 (PLANO 15): "Still watching?", with the seconds left before watching stops. */
function StillWatching({
  deadline,
  onContinue,
  onStop,
}: {
  deadline: number;
  onContinue: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const seconds = useSecondsLeft(deadline);
  return (
    <Message
      icon={Eye}
      title={t('player.stillWatching.title')}
      text={t('mobile.player.stillWatching', { seconds })}
    >
      <VideoButton primary label={t('player.stillWatching.continue')} onPress={onContinue} />
      <VideoButton label={t('player.stillWatching.stop')} onPress={onStop} />
    </Message>
  );
}

function Offer({
  expiresAt,
  controller,
}: {
  expiresAt: number;
  controller: WatchController<RnSource>;
}) {
  const { t } = useTranslation();
  const theme = useVideoTheme();
  const seconds = useOfferSeconds(expiresAt);
  return (
    <Message
      title={t('player.queue.offer')}
      text={t('player.queue.offerLeft', { seconds })}
      progress={
        <View style={styles.bar}>
          <View
            style={{
              height: 4,
              width: `${Math.min(100, (seconds * 100_000) / OFFER_MS)}%`,
              backgroundColor: theme.warning,
            }}
          />
        </View>
      }
    >
      <VideoButton
        primary
        label={t('player.queue.accept')}
        onPress={() => controller.acceptOffer()}
      />
      <VideoButton label={t('player.queue.decline')} onPress={() => controller.leaveQueue()} />
    </Message>
  );
}

/** An icon (a spinner while something is on its way), a title, a line and what to do about it. */
function Message({
  icon: StateIcon,
  title,
  text,
  progress,
  children,
}: {
  icon?: Icon | undefined;
  title: string;
  text?: string | undefined;
  /** A countdown bar, in place of the icon or the spinner. */
  progress?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      {StateIcon ? (
        <StateIcon size={28} color={VIDEO.foreground} />
      ) : progress ? null : (
        <ActivityIndicator size={LARGE} color={VIDEO.foreground} style={styles.spinner} />
      )}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      {progress}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </>
  );
}

/** A button on the black video area: buttons that do not fit side by side wrap to a second line. */
function VideoButton({
  label,
  onPress,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const theme = useVideoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: theme.primary, borderColor: theme.primary }
          : { backgroundColor: VIDEO.button, borderColor: VIDEO.buttonBorder },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text
        style={[styles.buttonText, { color: primary ? theme.primaryForeground : VIDEO.foreground }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center' },
  content: { alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 20 },
  spinner: { height: 28 },
  title: {
    color: VIDEO.foreground,
    fontFamily: font.semibold,
    fontSize: 16,
    lineHeight: 20,
    textAlign: 'center',
    // Clear of the arrow and the X in the corners of a 360 px video.
    maxWidth: 280,
  },
  text: {
    color: VIDEO.muted,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  bar: {
    width: 180,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: VIDEO.buttonBorder,
    marginBottom: 2,
  },
  button: {
    minHeight: 44,
    borderRadius: radius.control + 2,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: font.medium, fontSize: 15 },
});
