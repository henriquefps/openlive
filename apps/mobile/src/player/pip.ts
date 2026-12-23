// SPDX-License-Identifier: AGPL-3.0-only
import { requireOptionalNativeModule } from 'expo';
import { AppRegistry } from 'react-native';

// Android's picture-in-picture window for the player (OpenlivePipModule in modules/openlive-audio).
// A spike: only in a build made with EXPO_PUBLIC_OPENLIVE_PIP=1.

/** The window opened, its screen went off, or its X was tapped. */
export type PipState = 'shown' | 'hidden' | 'closed';

interface Native {
  setStream(url: string | null): void;
  addListener(event: 'onChange', listener: (e: { state: PipState }) => void): { remove(): void };
}

const module =
  process.env['EXPO_PUBLIC_OPENLIVE_PIP'] === '1'
    ? requireOptionalNativeModule<Native>('OpenlivePip')
    : null;

// The native side starts and finishes this task with the window. It does nothing: a headless task
// that is running is what keeps React Native's timers going while the activity is paused.
if (module) AppRegistry.registerHeadlessTask('OpenlivePip', () => () => new Promise(() => {}));

/** The stream the window shows when the app is left; null: leaving opens no window. */
export const setPipStream = (url: string | null): void => module?.setStream(url);

export const onPipChange = (listener: (state: PipState) => void): { remove(): void } =>
  module?.addListener('onChange', (e) => listener(e.state)) ?? { remove: () => undefined };
