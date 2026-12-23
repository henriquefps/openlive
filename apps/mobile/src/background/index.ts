// SPDX-License-Identifier: AGPL-3.0-only
import { requireOptionalNativeModule } from 'expo';
import { AppState } from 'react-native';
import { BackgroundClock, type Timers } from './clock.ts';

// The app's timers, replaced for everyone (libraries too: fetch needs them) at start-up, by
// importing this first (index.ts).

interface Native {
  wakeIn(ms: number): void;
  keepRunning(on: boolean): void;
  addListener(event: 'onWake', listener: () => void): { remove(): void };
}

const native = requireOptionalNativeModule<Native>('OpenliveClock');

const global = globalThis as unknown as Timers;

/** React Native's own, which stop in the background: for what only matters on screen. */
export const screenTimers: Timers = {
  setTimeout: global.setTimeout,
  clearTimeout: global.clearTimeout,
  setInterval: global.setInterval,
  clearInterval: global.clearInterval,
};

const clock = native ? new BackgroundClock(screenTimers, native) : null;

if (native && clock) {
  Object.assign(globalThis, {
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
  });
  native.addListener('onWake', clock.wake);
  AppState.addEventListener('change', (state) => clock.setAway(state !== 'active'));
}

/** Timers go on in the background while `who` holds them. */
export const holdTimers = (who: 'watch' | 'voice', on: boolean): void => clock?.hold(who, on);

/**
 * The app was left while watching: it keeps the network and the processor for the minute the brakes
 * take. Android 15 takes the network away after about 10 s otherwise.
 */
export const keepRunning = (on: boolean): void => native?.keepRunning(on);
