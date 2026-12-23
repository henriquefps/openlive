// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import { BackgroundClock } from '../src/background/clock.ts';

// React Native's timers stop when the app leaves the front; the native alarm takes over while
// something holds the clock.

let now: number;
let alarm: number | null;
/** React Native's side: it runs nothing by itself, as in the background. */
let platform: Map<number, () => void>;
let clock: BackgroundClock;

beforeEach(() => {
  now = 1_000;
  alarm = null;
  platform = new Map();
  let id = 0;
  const add = (callback: () => void) => {
    platform.set(++id, callback);
    return id;
  };
  const clear = (n: unknown) => void platform.delete(n as number);
  clock = new BackgroundClock(
    { setTimeout: add, clearTimeout: clear, setInterval: add, clearInterval: clear },
    { wakeIn: (ms) => (alarm = ms < 0 ? null : now + ms) },
    () => now,
  );
});

/** Time passes with only the native alarm running. */
function pass(ms: number): void {
  const end = now + ms;
  while (alarm !== null && alarm <= end) {
    now = alarm;
    alarm = null;
    clock.wake();
  }
  now = end;
}

describe('timers with the app away', () => {
  it('run at their time while something holds, also the ones set before leaving', () => {
    const ran: string[] = [];
    clock.setTimeout(() => ran.push(`before ${now}`), 10_000);
    clock.hold('watch', true);
    clock.setAway(true);
    clock.setTimeout(() => ran.push(`after ${now}`), 60_000);
    pass(9_999);
    expect(ran).toEqual([]);
    pass(60_000);
    expect(ran).toEqual(['before 11000', 'after 61000']);
    // Not a second time when the app is back and React Native runs what it had.
    expect(platform.size).toBe(0);
  });

  it('repeat an interval, once per period', () => {
    let ticks = 0;
    const id = clock.setInterval(() => ticks++, 1_000);
    clock.hold('voice', true);
    clock.setAway(true);
    pass(5_500);
    expect(ticks).toBe(5);
    clock.setAway(false);
    // The platform's own tick comes right after returning.
    platform.get(id as number)?.();
    expect(ticks).toBe(5);
    now += 1_000;
    platform.get(id as number)?.();
    expect(ticks).toBe(6);
  });

  it('a callback may clear the next one, and one that throws does not stop the others', () => {
    const errors: unknown[] = [];
    clock = new BackgroundClock(
      {
        setTimeout: () => Symbol(),
        clearTimeout: () => undefined,
        setInterval: () => Symbol(),
        clearInterval: () => undefined,
      },
      { wakeIn: (ms) => (alarm = ms < 0 ? null : now + ms) },
      () => now,
      (error) => errors.push(error),
    );
    const ran: string[] = [];
    clock.hold('watch', true);
    clock.setAway(true);
    clock.setTimeout(() => {
      clock.clearTimeout(second);
      throw new Error('first');
    }, 100);
    const second = clock.setTimeout(() => ran.push('second'), 100);
    clock.setTimeout(() => ran.push('third'), 100);
    pass(200);
    expect(ran).toEqual(['third']);
    expect(errors).toHaveLength(1);
  });

  it('nothing runs with nothing held: the phone sleeps', () => {
    let ran = false;
    clock.setTimeout(() => (ran = true), 100);
    clock.setAway(true);
    pass(10_000);
    expect(ran).toBe(false);
    expect(alarm).toBeNull();
    clock.hold('watch', true);
    pass(1);
    expect(ran).toBe(true);
    clock.hold('watch', false);
    clock.setTimeout(() => undefined, 5);
    expect(alarm).toBeNull();
  });
});
