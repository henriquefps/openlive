// SPDX-License-Identifier: AGPL-3.0-only
import {
  bearerToken,
  createApiClient,
  getMe,
  RoomConnection,
  socketPaths,
  ticketSocketUrl,
} from '@openlive/client';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { audio, focusGain, releaseMedia, setAudioMode } from '../audio/index.ts';
import { helloClientVersion } from '../lib/client-version.ts';
import { InstanceStore } from '../lib/storage.ts';
import { voicePrefsStore } from '../voice/store.ts';
import { CellularMonitor } from './cellular.ts';
import { WatchController, type WatchSnapshot } from './controller.ts';
import { createSession, createSource, type RnSource, setAudioVolume } from './rtc.ts';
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
// the volume and the audio focus. Rotation, the system bars and full screen belong to the screen.

export interface WatchTarget {
  origin: string;
  roomId: string;
  streamId: string;
  /** Join the queue at once if the stream is full (the viewer was asked). */
  joinQueue?: boolean;
}

export interface WatchSession {
  target: WatchTarget;
  controller: WatchController<RnSource>;
  getVolume: () => VolumeSetting;
  setVolume: (next: VolumeSetting) => void;
}

const store = new InstanceStore(SecureStore);
const clientVersion = helloClientVersion(Constants.expoConfig?.version);

const listeners = new Set<() => void>();
let current: { session: WatchSession; stop: () => void } | null = null;

const changed = () => {
  for (const listener of [...listeners]) listener();
};

export const watchHost = {
  getSession: (): WatchSession | null => current?.session ?? null,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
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
  const api = createApiClient({
    baseUrl: origin,
    auth: bearerToken(() => store.getToken(origin)),
  });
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
  };

  const foreground = (state: string) => {
    const active = state === 'active';
    controller.setForeground(active);
    if (!active) return;
    audio.refocus();
    if (connection.getState().status === 'reconnecting') connection.reconnect();
  };
  const appState = AppState.addEventListener('change', foreground);
  const off = [
    () => appState.remove(),
    // The token is gone (expired, revoked): the socket closes as unauthenticated.
    connection.subscribe(() => {
      if (connection.getState().ended?.kind === 'unauthenticated') onExpired(origin);
    }),
    controller.subscribe(applyVolume),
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
  controller.setForeground((AppState.currentState ?? 'active') === 'active');

  return {
    session,
    stop: () => {
      for (const unsubscribe of off) unsubscribe();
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
