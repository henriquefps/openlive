// SPDX-License-Identifier: AGPL-3.0-only
import { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import { PixelRatio, type View } from 'react-native';
import type { WatchSession } from './host.ts';

/** Tells the watch where its video is on screen, for the opening of Android's window. */
export function useVideoRect(session: WatchSession) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const onLayout = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      if (![x, y, width, height].every(Number.isFinite)) return;
      const px = PixelRatio.getPixelSizeForLayoutSize;
      session.setRect([px(x), px(y), px(width), px(height)]);
    });
  }, [session]);
  // Another stream in the same box: nothing is laid out again.
  useEffect(onLayout, [onLayout]);
  return [ref, onLayout] as const;
}
