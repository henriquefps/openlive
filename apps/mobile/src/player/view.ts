// SPDX-License-Identifier: AGPL-3.0-only
import type { ScreenKind } from '@openlive/client';
import type { WatchSnapshot, WatchSource } from './controller.ts';

// What the player asks and says, as pure functions of the watch.

type Watched = Pick<WatchSnapshot<WatchSource>, 'access' | 'stream' | 'viewers'>;

/**
 * Whether giving up this stream costs the viewer something: they hold a slot (or a place in line)
 * and the stream is full or someone waits, so coming back would mean the end of the queue.
 */
export function stopCosts({ access, stream, viewers }: Watched): boolean {
  if (!stream || !viewers) return false;
  const held = access?.kind === 'granted' || (access?.kind === 'full' && access.queue !== null);
  return held && (viewers.used >= viewers.limit || viewers.queueLength > 0);
}

/** Ends that nothing but Close follows. */
export const DEAD_ENDS: ReadonlySet<ScreenKind> = new Set([
  'ended',
  'noPermission',
  'roomExpired',
  'helperOffline',
  'helperOutdated',
]);
