// SPDX-License-Identifier: AGPL-3.0-only
import type { PrefsStorage } from '@openlive/client';

// Volume and mute of the watched stream: the audio track's own gain, on top of the phone's media
// volume (its buttons). Remembered per streamer (ADR 0023), under the web's key.

export interface VolumeSetting {
  /** 0–1. */
  volume: number;
  muted: boolean;
}

export const DEFAULT_VOLUME: VolumeSetting = { volume: 1, muted: false };
const PREFIX = 'openlive.volume.';

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return DEFAULT_VOLUME.volume;
  return Math.round(Math.min(1, Math.max(0, volume)) * 100) / 100;
}

export function loadVolume(streamerId: string, storage: PrefsStorage): VolumeSetting {
  try {
    const value = JSON.parse(storage.getItem(PREFIX + streamerId) ?? '') as Partial<VolumeSetting>;
    return {
      volume: typeof value.volume === 'number' ? clampVolume(value.volume) : DEFAULT_VOLUME.volume,
      muted: value.muted === true,
    };
  } catch {
    return DEFAULT_VOLUME;
  }
}

export const saveVolume = (
  streamerId: string,
  setting: VolumeSetting,
  storage: PrefsStorage,
): void => storage.setItem(PREFIX + streamerId, JSON.stringify(setting));

/** The gain to give the audio tracks. */
export const effectiveVolume = (setting: VolumeSetting): number =>
  setting.muted ? 0 : clampVolume(setting.volume);
