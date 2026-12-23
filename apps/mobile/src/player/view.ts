// SPDX-License-Identifier: AGPL-3.0-only
import { type ScreenKind, VIDEO_SCREENS } from '@openlive/client';
import type { WatchSnapshot, WatchSource } from './controller.ts';

// What the player asks and says, as pure functions of the watch.

type Watched = Pick<WatchSnapshot<WatchSource>, 'access' | 'stream' | 'viewers'>;

/**
 * Whether giving up this stream costs the viewer something: they hold a slot (or a place in line)
 * and the stream is full or someone waits, so coming back would mean the end of the queue.
 */
export function stopCosts({ access, stream, viewers }: Watched): boolean {
  if (!stream || !viewers) return false;
  const held = access?.kind === 'granted' || (access?.kind === 'full' && access.queue !== null);
  return held && (viewers.used >= viewers.limit || viewers.queueLength > 0);
}

/** Ends that nothing but Close follows. */
export const DEAD_ENDS: ReadonlySet<ScreenKind> = new Set([
  'ended',
  'noPermission',
  'roomExpired',
  'helperOffline',
  'helperOutdated',
]);

type Snapshot = Omit<WatchSnapshot<WatchSource>, 'source'> & { source: unknown };
export type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The video itself is what there is to see. */
export const showsVideo = ({ source, screen }: Pick<Snapshot, 'source' | 'screen'>): boolean =>
  source !== null && VIDEO_SCREENS.has(screen);

/** Nothing is held and nothing is coming: an end, or a full stream nobody is waiting for. */
export const isOver = ({ screen, access }: Pick<Snapshot, 'screen' | 'access'>): boolean =>
  DEAD_ENDS.has(screen) || (access?.kind === 'full' && access.queue === null);

/** "Still watching?" is open: until when. Not of a stream that ended meanwhile. */
export const askingUntil = ({ idle, screen }: Pick<Snapshot, 'idle' | 'screen'>): number | null =>
  idle.kind === 'asking' && !DEAD_ENDS.has(screen) ? idle.deadline : null;

/** What the player says when there is no picture to show; null while there is. */
export function stateText(
  t: Translate,
  snapshot: Snapshot,
): { title: string; text?: string | undefined } | null {
  const { screen, access, viewers, stream } = snapshot;
  const name = snapshot.ownerName ?? t('player.someone');
  if (snapshot.presence === 'released')
    return {
      title: t('mobile.player.background.title'),
      text: t('mobile.player.background.description'),
    };
  if (showsVideo(snapshot)) return null;
  if (screen === 'full') {
    const slots = viewers
      ? t('mobile.player.slots', { used: viewers.used, limit: viewers.limit })
      : undefined;
    if (access?.kind === 'offer') return { title: t('player.queue.offer') };
    const queue = access?.kind === 'full' ? access.queue : null;
    if (queue === 'joining') return { title: t('player.queue.joining'), text: slots };
    if (queue)
      return {
        title: t('player.queue.position', { position: queue.position, length: queue.length }),
        text: slots,
      };
    return {
      title: t('player.screen.full.title'),
      text: [slots, t('player.queue.joinHint')].filter(Boolean).join('. '),
    };
  }
  return {
    title: t(`player.screen.${screen}.title`, { name }),
    text:
      screen === 'paused' && stream?.pauseReason === 'source_hidden'
        ? t('player.screen.paused.sourceHidden', { name })
        : screen === 'ended' && snapshot.endedReason
          ? t(`player.endReason.${snapshot.endedReason}`, { name })
          : t(`player.screen.${screen}.description`, { name }),
  };
}

export type PipAction = 'sound' | 'mic' | 'keep';

export interface PipContent {
  title?: string;
  text?: string;
  /** The picture is there, dimmed under the words or alone. */
  picture: boolean;
  actions: { id: PipAction; icon: string; label: string }[];
}

/**
 * What Android's window shows: the picture alone; the streamer's pause, the curtain or a
 * reconnection in words; "Still watching?", where the buttons give way to one check mark.
 */
export function pipContent(
  t: Translate,
  snapshot: Snapshot,
  sound: { muted: boolean },
  /** Your microphone, when a tap can turn it on and off: in voice, not in push to talk. */
  mic: { muted: boolean } | null,
  now: number,
): PipContent {
  const asking = askingUntil(snapshot);
  if (asking !== null) {
    return {
      title: t('player.stillWatching.title'),
      text: t('mobile.player.stopsIn', { seconds: secondsLeft(asking, now) }),
      picture: true,
      actions: [{ id: 'keep', icon: 'check', label: t('player.stillWatching.continue') }],
    };
  }
  const state = stateText(t, snapshot);
  const actions: PipContent['actions'] = [
    {
      id: 'sound',
      icon: sound.muted ? 'soundOff' : 'sound',
      label: t(sound.muted ? 'mobile.player.unmute' : 'mobile.player.mute'),
    },
  ];
  if (mic) {
    actions.push({
      id: 'mic',
      icon: mic.muted ? 'micOff' : 'mic',
      label: t(mic.muted ? 'voice.unmute' : 'voice.mute'),
    });
  }
  return {
    ...(state ? { title: state.title } : {}),
    picture: state === null || snapshot.screen === 'reconnecting',
    actions,
  };
}

export const secondsLeft = (deadline: number, now: number): number =>
  Math.max(0, Math.ceil((deadline - now) / 1000));
