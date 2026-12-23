// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { keyboardOf } from '../src/hooks/use-phone.ts';
import { stripOrder } from '../src/routes/room/PhoneStage.tsx';

describe('keyboardOf', () => {
  it('sees a keyboard whether or not the browser shrinks the page', () => {
    // iPhone and Chrome: only the visual viewport shrinks.
    expect(keyboardOf(464, 800, 800)).toBe(true);
    // Firefox for Android: the page shrinks with it.
    expect(keyboardOf(464, 800, 464)).toBe(true);
  });
  it('does not take the address bar for one', () => {
    expect(keyboardOf(744, 800, 800)).toBe(false);
  });
});

describe('stripOrder', () => {
  const person = (
    id: string,
    how: { self?: boolean; track?: boolean; enlarged?: boolean } = {},
  ) => ({
    id,
    self: how.self ?? false,
    track: how.track ? {} : null,
    enlarged: how.enlarged ?? false,
  });
  it('puts a large face first, then you, the cameras and the photos', () => {
    const order = stripOrder([
      person('photo'),
      person('camera', { track: true }),
      person('you', { self: true }),
      person('large', { track: true, enlarged: true }),
      person('camera2', { track: true }),
    ]);
    expect(order.map((p) => p.id)).toEqual(['large', 'you', 'camera', 'camera2', 'photo']);
  });
});
