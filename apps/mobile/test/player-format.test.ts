// SPDX-License-Identifier: AGPL-3.0-only
import { resources as shared } from '@openlive/client/i18n';
import type { Layer, StatsSample, WatchAccess } from '@openlive/client';
import type { StreamInfo } from '@openlive/protocol';
import { describe, expect, it } from 'vitest';
import { layerLabel, qualityOptions, statsLines } from '../src/player/format.ts';
import en from '../src/i18n/locales/en.json';
import { mergeTexts, type Texts } from '../src/i18n/merge.ts';
import { isOver, pipContent, stopCosts } from '../src/player/view.ts';
import {
  clampVolume,
  DEFAULT_VOLUME,
  effectiveVolume,
  loadVolume,
  saveVolume,
} from '../src/player/volume.ts';

const LAYERS: Layer[] = [
  { rid: 'f', height: 1440, fps: 120 },
  { rid: 'h', height: 720, fps: 60 },
  { rid: 'q', height: 480, fps: 30 },
];

describe('quality menu', () => {
  it('lists Automatic first, then the layers highest first', () => {
    expect(qualityOptions(LAYERS)).toEqual([
      { value: 'auto', label: null },
      { value: 'f', label: '1440p120' },
      { value: 'h', label: '720p60' },
      { value: 'q', label: '480p30' },
    ]);
  });

  it('has no menu for a stream with one layer or none', () => {
    expect(qualityOptions([])).toEqual([]);
    expect(qualityOptions(LAYERS.slice(0, 1))).toEqual([]);
  });

  it('names a layer by height and rounded frame rate', () => {
    expect(layerLabel({ height: 1080, fps: 59.94 })).toBe('1080p60');
  });
});

describe('stats lines', () => {
  const sample = {
    width: 1920,
    height: 1080,
    fps: 59.6,
    bitrateBps: 8_400_000,
    loss: 0.012,
    jitterBufferMs: 41.2,
    rttMs: 23.4,
    codec: 'H264',
    decodeMs: 3.14,
  } as StatsSample;

  it('shows what the sample has, in order, with the AV1/H.264 codec in capitals', () => {
    const lines = statsLines(sample, { layer: '1080p60', ttffMs: 640, codec: 'av1' });
    expect(lines.map((l) => `${l.key}=${l.value}`)).toEqual([
      'resolution=1920×1080',
      'fps=60',
      'bitrate=8.4 Mbps',
      'loss=1.2 %',
      'jitterBuffer=41 ms',
      'rtt=23 ms',
      'codec=AV1',
      'layer=1080p60',
      'decode=3.1 ms',
      'ttff=640 ms',
    ]);
  });

  it('shows nothing before the first sample', () => {
    expect(statsLines(null, { layer: null, ttffMs: null, codec: null })).toEqual([]);
  });
});

describe('volume', () => {
  it('clamps', () => {
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(Number.NaN)).toBe(1);
  });

  it('is remembered per streamer, and starts at the default for a new one or a broken value', () => {
    const saved = new Map<string, string>([['openlive.volume.u_bad', '{']]);
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    };
    saveVolume('u_ana', { volume: 0.4, muted: true }, storage);
    expect(loadVolume('u_ana', storage)).toEqual({ volume: 0.4, muted: true });
    expect(loadVolume('u_bruno', storage)).toEqual(DEFAULT_VOLUME);
    expect(loadVolume('u_bad', storage)).toEqual(DEFAULT_VOLUME);
  });

  it('is silent while muted', () => {
    expect(effectiveVolume(DEFAULT_VOLUME)).toBe(1);
    expect(effectiveVolume({ volume: 0.7, muted: true })).toBe(0);
  });
});

describe('player texts', () => {
  it('carry every screen the state overlay can show', () => {
    const { player } = mergeTexts(shared.en.translation, en) as { player: { screen: Texts } };
    const screens = player.screen;
    for (const key of [
      'connecting',
      'paused',
      'curtain',
      'reconnecting',
      'ended',
      'noPermission',
      'roomExpired',
      'helperOffline',
      'helperOutdated',
      'full',
    ]) {
      expect(screens[key], key).toBeDefined();
    }
  });
});

describe('stopping, or going to another stream', () => {
  const stream = { streamId: 'st_1' } as StreamInfo;
  const granted: WatchAccess = { kind: 'granted', slotId: 's', expiresAt: 0, leaseMs: 1 };
  const viewers = (used: number, queueLength = 0) => ({ used, limit: 6, queueLength });

  it('asks only when coming back would mean the queue', () => {
    expect(stopCosts({ access: granted, stream, viewers: viewers(2) })).toBe(false);
    expect(stopCosts({ access: granted, stream, viewers: viewers(6) })).toBe(true);
    expect(stopCosts({ access: granted, stream, viewers: viewers(5, 1) })).toBe(true);
    const waiting: WatchAccess = { kind: 'full', queue: { position: 1, length: 2 } };
    expect(stopCosts({ access: waiting, stream, viewers: viewers(6, 2) })).toBe(true);
  });

  it('does not ask without a slot or a place in line, or once the stream ended', () => {
    const full: WatchAccess = { kind: 'full', queue: null };
    expect(stopCosts({ access: full, stream, viewers: viewers(6) })).toBe(false);
    expect(stopCosts({ access: granted, stream: null, viewers: viewers(6) })).toBe(false);
  });
});

describe("Android's window", () => {
  const t = (key: string) => key;
  const live = {
    screen: 'live',
    source: {},
    access: null,
    viewers: null,
    stream: { streamId: 'st_1' },
    ownerName: 'Ana',
    endedReason: null,
    presence: 'foreground',
    idle: { kind: 'watching' },
  } as unknown as Parameters<typeof pipContent>[1];
  const show = (patch: object, mic: { muted: boolean } | null = null) =>
    pipContent(t, { ...live, ...patch }, { muted: false }, mic, 1_000);
  const ids = (content: ReturnType<typeof show>) => content.actions.map((a) => a.id);

  it('shows only the picture, with sound and, in voice, the microphone', () => {
    expect(show({})).toMatchObject({ picture: true });
    expect(show({}).title).toBeUndefined();
    expect(ids(show({}))).toEqual(['sound']);
    expect(ids(show({}, { muted: true }))).toEqual(['sound', 'mic']);
  });

  it('turns "Still watching?" into words and one check mark', () => {
    const asking = show({ idle: { kind: 'asking', deadline: 43_000 } }, { muted: false });
    expect(asking).toMatchObject({ title: 'player.stillWatching.title', picture: true });
    expect(ids(asking)).toEqual(['keep']);
    // The stream ended meanwhile: nothing left to ask about.
    const ended = show({ screen: 'ended', idle: { kind: 'asking', deadline: 43_000 } });
    expect(ended.title).toBe('player.screen.ended.title');
  });

  it('says paused or curtain without the frozen picture, and keeps it while reconnecting', () => {
    expect(show({ screen: 'paused' })).toMatchObject({
      title: 'player.screen.paused.title',
      picture: false,
    });
    expect(show({ screen: 'curtain' }).picture).toBe(false);
    expect(show({ screen: 'reconnecting' }).picture).toBe(true);
  });

  it('is over when the stream ended or the slot was lost, not while waiting in line', () => {
    expect(isOver({ screen: 'ended', access: null })).toBe(true);
    expect(isOver({ screen: 'full', access: { kind: 'full', queue: null } })).toBe(true);
    const queue = { position: 1, length: 1 };
    expect(isOver({ screen: 'full', access: { kind: 'full', queue } })).toBe(false);
  });
});
