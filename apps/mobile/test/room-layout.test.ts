// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { fitRoom, type RoomSpace } from '../src/lib/room-layout.ts';

// The order of what gives way when the messages have no room, at the sizes of the approved design:
// 360 px wide, 24 px of status bar and 20 px of gesture area.

const watching = (screen: number, more: Partial<RoomSpace> = {}): RoomSpace => ({
  height: screen - 44,
  width: 360,
  fontScale: 1,
  stage: 'video',
  stateHeight: 0,
  typing: false,
  chat: true,
  people: true,
  moreStreams: false,
  dock: true,
  note: false,
  ...more,
});
const KEYBOARD = 292;

describe('the height of the room', () => {
  it('fits everything on a normal phone', () => {
    expect(fitRoom(watching(800))).toEqual({ stage: 203, chatTitle: true, people: 'strip' });
  });

  it('gives up the chat title first, then the strip, never the video', () => {
    expect(fitRoom(watching(680))).toEqual({ stage: 203, chatTitle: false, people: 'strip' });
    expect(fitRoom(watching(640))).toEqual({ stage: 203, chatTitle: false, people: 'photos' });
    expect(fitRoom(watching(800, { fontScale: 1.3, stateHeight: 262 }))).toMatchObject({
      stage: 262,
      chatTitle: false,
    });
  });

  it('shrinks the video only with the keyboard open, down to 120 px', () => {
    const typing = (screen: number) =>
      fitRoom(watching(screen, { height: screen - 44 - KEYBOARD, typing: true })).stage;
    expect(typing(800)).toBeGreaterThan(190);
    expect(typing(640)).toBe(120);
    expect(typing(560)).toBe(120);
  });

  it('shrinks the preview of a stream not watched yet', () => {
    const small = fitRoom(watching(640, { height: 540, stage: 'preview', moreStreams: true }));
    expect(small).toEqual({ stage: 120, chatTitle: false, people: 'photos' });
  });
});
