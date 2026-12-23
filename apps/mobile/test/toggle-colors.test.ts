// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../src/lib/color.ts';
import { type Mode, PALETTES, paletteColors } from '../src/lib/palette.ts';
import { SWITCH, SWITCH_SMALL, thumbOffset, toggleColors } from '../src/lib/toggle-colors.ts';

const MODES: Mode[] = ['light', 'dark'];

describe('toggleColors', () => {
  for (const id of PALETTES) {
    for (const mode of MODES) {
      it(`${id}/${mode}: the on thumb stands out from the primary track`, () => {
        const colors = paletteColors(id, mode);
        const on = toggleColors(colors, true);
        expect(on.trackOn).toBe(colors.primary);
        expect(contrastRatio(on.thumb, on.trackOn)).toBeGreaterThan(3);
      });

      it(`${id}/${mode}: the off thumb stands out from the off track`, () => {
        const colors = paletteColors(id, mode);
        const off = toggleColors(colors, false);
        expect(contrastRatio(off.thumb, off.trackOff)).toBeGreaterThan(2);
      });
    }
  }
});

describe('thumbOffset', () => {
  for (const size of [SWITCH, SWITCH_SMALL]) {
    it(`${size.width} px: rests at the start when off, with the same gap at the end when on`, () => {
      const thumb = size.height - 2 * size.padding;
      expect(thumbOffset(size, false)).toBe(0);
      expect(size.width - size.padding - thumb - thumbOffset(size, true)).toBe(size.padding);
    });
  }
});
