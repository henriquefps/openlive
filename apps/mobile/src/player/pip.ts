// SPDX-License-Identifier: AGPL-3.0-only
import { requireOptionalNativeModule } from 'expo';
import { voicePrefsStore } from '../voice/store.ts';
import type { PipAction, PipContent } from './view.ts';

// Android's picture-in-picture window for the stream being watched (OpenlivePipModule in
// modules/openlive-audio, ADR 0062). host.ts says what it shows; React Native stays paused behind
// it, so nothing here renders.

/**
 * The window opened; it was opened back into the app; it is not on screen (the screen went off, or
 * the app closed it); or its X was tapped.
 */
export type PipState = 'shown' | 'expanded' | 'hidden' | 'closed';

export interface PipUpdate extends PipContent {
  /** Leaving the app opens the window. */
  autoEnter: boolean;
  url: string | null;
  /** The stream's size, for the window's shape. */
  width: number | null;
  height: number | null;
  /** Where the video is on screen, in pixels: the window grows out of it. */
  rect: [number, number, number, number] | null;
}

interface Native {
  isSupported(): boolean;
  update(next: Omit<PipUpdate, 'picture'>): void;
  close(): void;
  addListener(event: 'onChange', listener: (e: { state: PipState }) => void): { remove(): void };
  addListener(event: 'onAction', listener: (e: { id: PipAction }) => void): { remove(): void };
}

const module = requireOptionalNativeModule<Native>('OpenlivePip');

/** Android 12 or later, on a device that has the window. */
export const pipSupported: boolean = module?.isSupported() ?? false;

const KEY = 'openlive.pip';
const listeners = new Set<() => void>();

/** Settings > Player: the window opens by itself (the default) or never. */
export const pipSetting = {
  get: (): boolean => voicePrefsStore.getItem(KEY) !== 'off',
  set: (on: boolean): void => {
    voicePrefsStore.setItem(KEY, on ? 'on' : 'off');
    for (const listener of [...listeners]) listener();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

const NOTHING: PipUpdate = {
  autoEnter: false,
  url: null,
  width: null,
  height: null,
  rect: null,
  picture: false,
  actions: [],
};

let sent = '';

/** null: nothing is watched, leaving the app opens no window. */
export function updatePip(next: PipUpdate | null): void {
  if (!module || !pipSupported) return;
  const { picture, ...update } = next ?? NOTHING;
  if (!picture) update.url = null;
  const key = JSON.stringify(update);
  if (key === sent) return;
  sent = key;
  module.update(update);
}

export const closePip = (): void => module?.close();

export function onPip(
  onChange: (state: PipState) => void,
  onAction: (id: PipAction) => void,
): () => void {
  const subscriptions = [
    module?.addListener('onChange', (e) => onChange(e.state)),
    module?.addListener('onAction', (e) => onAction(e.id)),
  ];
  return () => subscriptions.forEach((s) => s?.remove());
}
