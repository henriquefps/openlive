// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, useSyncExternalStore } from 'react';

// A page that takes the whole screen (the room on a phone): the shell hides its top bar, sidebar
// and bottom bar and gives the page the visible height (routes/RootLayout.tsx).

let holders = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  holders += by;
  for (const listener of listeners) listener();
};

export function useHoldFullPage(hold: boolean): void {
  useLayoutEffect(() => {
    if (!hold) return;
    change(1);
    return () => change(-1);
  }, [hold]);
}

export function useFullPage(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => holders > 0,
  );
}
