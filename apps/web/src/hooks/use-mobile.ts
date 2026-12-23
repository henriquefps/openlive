// SPDX-License-Identifier: AGPL-3.0-only
import { useSyncExternalStore } from 'react';

const MOBILE_BREAKPOINT = 768;
// Also below 48rem, Tailwind's `md`, which hides the sidebar in the CSS: with a larger browser font
// or a fractional width the two differ, and there would be neither a sidebar nor the bottom bar.
const QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px), not all and (min-width: 48rem)`;

function subscribe(onChange: () => void): () => void {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
