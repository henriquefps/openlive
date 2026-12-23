// SPDX-License-Identifier: AGPL-3.0-only
import { getMe, RoomConnection, socketPaths, ticketSocketUrl } from '@openlive/client';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { audio, focusGain, releaseMedia, setAudioMode } from '../audio/index.ts';
import { holdTimers, keepRunning } from '../background/index.ts';
import i18n from '../i18n/index.ts';
import { helloClientVersion } from '../lib/client-version.ts';
import { createAppClient } from '../lib/api.ts';
import { dialogs } from '../lib/dialogs.ts';
import { InstanceStore } from '../lib/storage.ts';
import { toast } from '../notices/notify.ts';
import { voiceSessions } from '../voice/host.ts';
import { voicePrefsStore } from '../voice/store.ts';
import { voiceControls } from '../voice/view.ts';
import { CellularMonitor } from './cellular.ts';
import { WatchController, type WatchSnapshot } from './controller.ts';
import { closePip, onPip, pipSetting, type PipUpdate, updatePip } from './pip.ts';
import { createSession, createSource, type RnSource, setAudioVolume, videoUrl } from './rtc.ts';
import {
  DEAD_ENDS,
  isOver,
  type PipAction,
  pipContent,
  showsVideo,
  stateText,
  type Translate,
} from './view.ts';
import {
  DEFAULT_VOLUME,
  effectiveVolume,
  loadVolume,
  saveVolume,
  type VolumeSetting,
} from './volume.ts';

// The stream the app is watching, at most one: the app's, not a screen's (as voice/host.ts), so
// what shows it can change without the connection dropping. A session is its own room socket (like
// a second tab of the web: the viewer slot belongs to the socket, so it is given back when the
// watch stops or the socket drops), the room's SFU session, the WatchController that ties them,
// the volume, the audio focus, and Android's window when the app is left. Rotation, the system bars
// and full screen belong to the room's screen.

export interface WatchTarget {
  origin: string;
  spaceId: string;
  roomId: string;
  roomName: string;
  streamId: string;
  /** Join the queue at once if the stream is full (the viewer was asked). */
  joinQueue?: boolean;
}

export interface WatchSession {
  target: WatchTarget;
  controller: WatchController<RnSource>;
  getVolume: () => VolumeSetting;
  setVolume: (next: VolumeSetting) => void;
  /** Where its video is on screen, in pixels: Android's window grows out of it. */
  setRect: (rect: PipUpdate['rect']) => void;
}

/** Which room's screen is open, as `setViewed` takes it. */
export const roomKey = (origin: string, roomId: string): string => `${origin}/${roomId}`;

const store = new InstanceStore(SecureStore);
const clientVersion = helloClientVersion(Constants.expoConfig?.version);

const listeners = new Set<() => void>();
let current: { session: WatchSession; stop: () => void } | null = null;
/** The room screen on top, if any: its stream is drawn there, not in the mini player. */
let viewed: string | null = null;
const isViewed = ({ target }: WatchSession): boolean =>
  viewed === roomKey(target.origin, target.roomId);

const changed = () => {
  for (const listener of [...listeners]) listener();
};

export const watchHost = {
  getSession: (): WatchSession | null => current?.session ?? null,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getViewed: (): string | null => viewed,
  /** A room's screen opened, or none is open. Leaving keeps the stream, unless there is nothing left. */
  setViewed(key: string | null): void {
    viewed = key;
    const session = current?.session;
    if (session && !isViewed(session) && isOver(session.controller.getSnapshot())) this.close();
    else changed();
  },
  /** Watches a stream; the one being watched stops and its slot goes back. */
  open(target: WatchTarget, onExpired: (origin: string) => void): void {
    current?.stop();
    // Media audio: the volume keys move the media volume, Bluetooth uses A2DP, and the app holds
    // audio focus (a call or other music takes it, `focusGain`).
    setAudioMode('media');
    current = start(target, onExpired);
    changed();
  },
  close(): void {
    if (!current) return;
    current.stop();
    current = null;
    releaseMedia();
    changed();
  },
};

function start(target: WatchTarget, onExpired: (origin: string) => void) {
  const { origin, roomId, streamId } = target;
  const api = createAppClient(origin, () => store.getToken(origin));
  const connection = new RoomConnection({
    url: ticketSocketUrl(api, socketPaths.room(roomId)),
    tabId: Crypto.randomUUID(),
    clientVersion,
  });
  const rtc = createSession(api, roomId);
  const cellular = new CellularMonitor(Network);
  const controller = new WatchController<RnSource>({
    room: connection,
    streamId,
    joinQueue: target.joinQueue ?? false,
    cellular: () => cellular.cellular,
    onIdleStop: () => watchHost.close(),
    // The same windows the web posts (POST /api/metrics/viewer); a failed post is dropped.
    metrics: {
      roomId,
      send: (body) => void api.send('POST', '/api/metrics/viewer', body).catch(() => undefined),
    },
    createSource: (stream, slotId) => createSource(rtc, stream, slotId),
    isTrackMuted: (source) => source.stream.getVideoTracks()[0]?.muted ?? false,
  });

  let volume = DEFAULT_VOLUME;
  let streamer: string | null = null;
  // Volume and mute follow the audio tracks a pull brings in, times what audio focus allows.
  let applied = '';
  const applyVolume = () => {
    const { source, sourceState, stream } = controller.getSnapshot();
    if (stream && stream.userId !== streamer) {
      streamer = stream.userId;
      volume = loadVolume(streamer, voicePrefsStore);
    }
    const gain = effectiveVolume(volume) * focusGain(audio.getFocus());
    const tracks = source?.stream.getAudioTracks().map((t) => t.id);
    const next = `${sourceState?.kind} ${tracks?.join()} ${gain}`;
    if (!source || next === applied) return;
    applied = next;
    setAudioVolume(source.stream, gain);
  };

  const session: WatchSession = {
    target,
    controller,
    getVolume: () => volume,
    setVolume: (next) => {
      volume = next;
      if (streamer) saveVolume(streamer, next, voicePrefsStore);
      applyVolume();
      changed();
    },
    setRect: (next) => {
      rect = next;
      refresh();
    },
  };

  // Watched: the app is in front, or in Android's window, where React Native calls it background.
  let front = (AppState.currentState ?? 'active') === 'active';
  let inWindow = false;
  const watched = () => {
    const on = front || inWindow;
    controller.setForeground(on);
    // The brakes that follow (10 s, 1 min) need the network, also with the screen off.
    keepRunning(!on && controller.getSnapshot().presence !== 'released');
  };
  const appState = AppState.addEventListener('change', (state) => {
    front = state === 'active';
    watched();
    if (!front) return;
    audio.refocus();
    if (connection.getState().status === 'reconnecting') connection.reconnect();
  });

  let rect: PipUpdate['rect'] = null;
  const microphone = () => {
    const active = voiceSessions.getState().active;
    if (!active) return null;
    const voice = active.parts.voice.getState();
    const c = voiceControls(voice);
    // A button of the window is a tap: it cannot be held to talk.
    if (!c.joined || !c.canMute || voice.pushToTalk) return null;
    return { muted: voice.muted, client: active.parts.client };
  };
  // Nothing more to do with the app away, once the slot's release had a moment to leave the phone.
  let ending: ReturnType<typeof setTimeout> | null = null;
  const settle = (released: boolean) => {
    if (!released) {
      if (ending !== null) clearTimeout(ending);
      ending = null;
      holdTimers('watch', true);
    } else
      ending ??= setTimeout(() => {
        keepRunning(false);
        holdTimers('watch', false);
      }, 2_000);
  };
  const refresh = () => {
    const snapshot = controller.getSnapshot();
    if (!snapshot.closed) settle(snapshot.presence === 'released');
    if (snapshot.closed) return;
    if (DEAD_ENDS.has(snapshot.screen) && !isViewed(session)) {
      // No screen of its own to say why: the row goes, with a word.
      const state = stateText(i18n.t as Translate, snapshot);
      if (state) toast(state.text ?? state.title);
      watchHost.close();
      return;
    }
    if (inWindow && isOver(snapshot)) closePip();
    const { source, sample } = snapshot;
    updatePip({
      ...pipContent(i18n.t as Translate, snapshot, volume, microphone(), Date.now()),
      autoEnter: pipSetting.get() && !dialogs.isOpen() && showsVideo(snapshot),
      url: source && videoUrl(source),
      width: sample?.width ?? null,
      height: sample?.height ?? null,
      rect,
    });
  };
  const act = (id: PipAction) => {
    controller.activity();
    if (id === 'keep') controller.confirmWatching();
    else if (id === 'sound') session.setVolume({ ...volume, muted: !volume.muted });
    else {
      const mic = microphone();
      mic?.client.setMuted(!mic.muted);
    }
    refresh();
  };

  const off = [
    () => appState.remove(),
    onPip((state) => {
      inWindow = state === 'shown';
      if (state === 'closed') watchHost.close();
      // Back in the app, its own state says so in a moment.
      else if (state !== 'expanded') watched();
      refresh();
    }, act),
    dialogs.subscribe(refresh),
    pipSetting.subscribe(refresh),
    voiceSessions.subscribe(refresh),
    // The token is gone (expired, revoked): the socket closes as unauthenticated.
    connection.subscribe(() => {
      if (connection.getState().ended?.kind === 'unauthenticated') onExpired(origin);
    }),
    controller.subscribe(() => {
      applyVolume();
      refresh();
    }),
    audio.subscribe(applyVolume),
  ];
  cellular.start();
  // The server may turn the "Still watching?" brake off for everyone (viewerBrakes in /api/me).
  void getMe(api)
    .then((me) => {
      if (me?.viewerBrakes) controller.setIdleCheck(me.viewerBrakes.idleCheck);
    })
    .catch(() => undefined);
  connection.start();
  rtc.start();
  controller.start();
  watched();
  refresh();

  return {
    session,
    stop: () => {
      for (const unsubscribe of off) unsubscribe();
      if (inWindow) closePip();
      updatePip(null);
      if (ending !== null) clearTimeout(ending);
      // Closed from Android's window: the app is away, and in battery saver without network, so
      // giving back the slot needs what leaving needs, for a moment.
      holdTimers('watch', !front);
      keepRunning(!front);
      if (!front)
        setTimeout(() => {
          if (current) return;
          keepRunning(false);
          holdTimers('watch', false);
        }, 5_000);
      controller.close();
      cellular.stop();
      // The pulled tracks are closed before the session leaves (never unsubscribe after leave).
      void rtc.closeAfterUnpulls();
      connection.stop();
    },
  };
}

/** What the app is watching now; null when nothing. */
export const useWatchSession = (): WatchSession | null =>
  useSyncExternalStore(watchHost.subscribe, watchHost.getSession);

/** The room whose screen is open. */
export const useViewed = (): string | null =>
  useSyncExternalStore(watchHost.subscribe, watchHost.getViewed);

export const useVolume = (session: WatchSession): VolumeSetting =>
  useSyncExternalStore(watchHost.subscribe, session.getVolume);

const never = () => () => undefined;
const nothing = () => null;

/** The controller's snapshot, re-rendering on every change. */
export const useWatchSnapshot = (session: WatchSession | null): WatchSnapshot<RnSource> | null =>
  useSyncExternalStore<WatchSnapshot<RnSource> | null>(
    session?.controller.subscribe ?? never,
    session?.controller.getSnapshot ?? nothing,
  );
