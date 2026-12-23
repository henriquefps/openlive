// SPDX-License-Identifier: AGPL-3.0-only
import type { Colors } from './palette.ts';

export interface ToggleColors {
  trackOn: string;
  trackOff: string;
  thumb: string;
}

/**
 * The colors of a switch, from the theme only (the system accent would show through as teal on
 * Android): the primary track with the on-primary thumb when on, the muted track with a muted
 * foreground thumb when off.
 */
export function toggleColors(colors: Colors, value: boolean): ToggleColors {
  return {
    trackOn: colors.primary,
    trackOff: colors.muted,
    thumb: value ? colors.primaryForeground : colors.mutedForeground,
  };
}

export interface SwitchSize {
  width: number;
  height: number;
  /** Between the track's edge and the thumb. */
  padding: number;
}

export const SWITCH: SwitchSize = { width: 52, height: 32, padding: 4 };
export const SWITCH_SMALL: SwitchSize = { width: 44, height: 26, padding: 3 };
/** The track's border, inside its box. */
export const SWITCH_BORDER = 2;

/** How far the thumb is from its off position. */
export const thumbOffset = (size: SwitchSize, value: boolean): number =>
  value ? size.width - size.height : 0;
