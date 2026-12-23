// SPDX-License-Identifier: AGPL-3.0-only
import { useSyncExternalStore } from 'react';

// Installing the web app: whether it already is, and the browser's own install dialog, which
// Chrome and Edge hand to the page once and early (this module loads with the shell).

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offered: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
function offer(event: InstallPromptEvent | null): void {
  offered = event;
  for (const listener of listeners) listener();
}

window.addEventListener('beforeinstallprompt', (event) => offer(event as InstallPromptEvent));
window.addEventListener('appinstalled', () => offer(null));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Opens the browser's install dialog; null while the browser does not offer it. */
export function useInstallPrompt(): (() => void) | null {
  const event = useSyncExternalStore(subscribe, () => offered);
  if (!event) return null;
  return () => {
    // The browser takes each offer once.
    offer(null);
    void event.prompt();
  };
}

/** Whether this is the installed app, not a browser tab. */
export const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  // iPhone and iPad before they had display-mode.
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
