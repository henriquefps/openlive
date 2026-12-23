// SPDX-License-Identifier: AGPL-3.0-only
import { paletteColors } from '../lib/palette.ts';
import { useTheme } from '../theme.ts';

// The video area is black in both themes (ADR 0014): what sits on it takes the dark theme's
// tokens, on these surfaces.

export const VIDEO = {
  background: '#000',
  foreground: '#fbfbf9',
  muted: '#c9c8c1',
  /** Behind a line of text or a pill over the picture. */
  scrim: 'rgba(0,0,0,0.72)',
  /** Over the picture while the controls show, and over the last picture in a state. */
  dim: 'rgba(0,0,0,0.42)',
  state: 'rgba(0,0,0,0.8)',
  button: 'rgba(255,255,255,0.1)',
  buttonBorder: 'rgba(255,255,255,0.28)',
  track: 'rgba(255,255,255,0.55)',
  rule: 'rgba(255,255,255,0.4)',
} as const;

/** The dark theme's tokens in the chosen palette, whatever the app's mode is. */
export const useVideoTheme = () => paletteColors(useTheme().palette, 'dark');
