// SPDX-License-Identifier: AGPL-3.0-only
import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiSend } from '../api/client.ts';
import { isIos } from '../lib/tips.ts';
import { isInstalled } from './install.ts';

// This browser's notifications (Web Push, ADR 0066, docs/PROTOCOL.md 11.10): what it can do, turning
// them on and off, and keeping the registration right on later visits. public/sw.js shows them.

/** What a notification may be about, each with its switch. */
export interface PushChoice {
  mentions: boolean;
  streams: boolean;
}

interface ServerPush {
  publicKey: string | null;
  browser: (PushChoice & { endpoint: string; locale: string }) | null;
}

/** `ios-install`: an iPhone only notifies for a web app on its Home Screen. */
export type PushSupport = 'ios-install' | 'unsupported' | 'blocked' | 'ready';

export function pushSupport(): PushSupport {
  if (isIos() && !isInstalled()) return 'ios-install';
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission === 'denied' ? 'blocked' : 'ready';
}

const subscriptionHere = async (): Promise<PushSubscription | null> =>
  (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null;

const serverPush = () => apiGet<ServerPush>('/api/push/web');

/** The server's key, and what this browser is told about (null: notifications are off here). */
export const browserPushQuery = queryOptions({
  queryKey: ['me', 'push'],
  queryFn: async (): Promise<{ publicKey: string | null; choice: PushChoice | null }> => {
    const [{ publicKey, browser }, here] = await Promise.all([serverPush(), subscriptionHere()]);
    return { publicKey, choice: here && browser?.endpoint === here.endpoint ? browser : null };
  },
});

// What this person chose on this browser. The server forgets a browser whose push address
// changed, or when the instance's keys do; the next visit registers it again from here.
const KEY = 'openlive.push';

function remembered(userId: string): PushChoice | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as
      (PushChoice & { userId: string }) | null;
    return saved?.userId === userId ? saved : null;
  } catch {
    return null;
  }
}

function remember(value: (PushChoice & { userId: string }) | null): void {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage the registration still works until its address changes.
  }
}

function keyOf(subscription: PushSubscription): string | null {
  const key = subscription.options.applicationServerKey;
  if (!key) return null;
  return btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

async function register(publicKey: string, choice: PushChoice, locale: string): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  let subscription = await pushManager.getSubscription();
  if (subscription && keyOf(subscription) !== publicKey) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { endpoint, keys } = subscription.toJSON();
  const { mentions, streams } = choice;
  await apiSend('PUT', '/api/push/web', { endpoint, keys, mentions, streams, locale });
}

/**
 * Turns notifications on here, or changes what they are about. Call it straight from the tap:
 * browsers only ask for the permission then. False: the person did not allow them.
 */
export async function savePush(
  userId: string,
  publicKey: string,
  choice: PushChoice,
  locale: string,
): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await register(publicKey, choice, locale);
  remember({ userId, mentions: choice.mentions, streams: choice.streams });
  return true;
}

/** Turns them off in this browser; the push service forgets it too. */
export async function stopPush(): Promise<void> {
  await apiSend('DELETE', '/api/push/web');
  await forgetPush();
}

/** After signing out: the server already forgot this browser with the session. */
export async function forgetPush(): Promise<void> {
  remember(null);
  try {
    await showBadge(0);
    const registration = await navigator.serviceWorker?.getRegistration();
    for (const shown of (await registration?.getNotifications?.()) ?? []) shown.close();
    await (await registration?.pushManager?.getSubscription())?.unsubscribe();
  } catch {
    // The push service tells the server when it next sends.
  }
}

/** On a visit: registers this browser again if its address, the keys or the language changed. */
export async function syncPush(userId: string, locale: string): Promise<void> {
  const choice = remembered(userId);
  if (!choice || pushSupport() !== 'ready' || Notification.permission !== 'granted') return;
  const [{ publicKey, browser }, here] = await Promise.all([serverPush(), subscriptionHere()]);
  if (!publicKey) return;
  const same = here && browser?.endpoint === here.endpoint && keyOf(here) === publicKey;
  if (!same || browser.locale !== locale) {
    await register(publicKey, browser ?? choice, locale);
  }
}

/** Shared with public/sw.js, which adds the mentions that arrive while the app is closed. */
const BADGE_CACHE = 'openlive-badge';
const BADGE_KEY = '/unread-mentions';

/** The number on the app's icon, where the browser has one. */
export async function showBadge(count: number): Promise<void> {
  if (!('setAppBadge' in navigator)) return;
  try {
    await (await caches.open(BADGE_CACHE)).put(BADGE_KEY, new Response(String(count)));
    await (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge());
  } catch {
    // Only a number on an icon.
  }
}
