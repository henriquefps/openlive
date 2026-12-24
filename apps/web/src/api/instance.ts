// SPDX-License-Identifier: AGPL-3.0-only
import { instanceInfo } from '@openlive/client';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { webApi } from './client.ts';
import { queryClient } from './query-client.ts';

/** What the admin set (ADR 0064); null for each default. */
export interface InstanceIdentity {
  name: string | null;
  /** A path on this origin. */
  icon: string | null;
}

/** Without a name of its own, the web app goes by this one. */
const APP_NAME = 'Openlive';

// The last answer is kept in this browser, so the next visit opens with the right name and icon.
const KEY = 'openlive.instance';

function remembered(): { identity: InstanceIdentity | null; at: number } | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as ReturnType<typeof remembered>;
  } catch {
    return null;
  }
}

/** The instance's own name and icon, for anyone; null when it has neither. */
export const instanceIdentityQuery = queryOptions({
  queryKey: ['instance'],
  queryFn: async (): Promise<InstanceIdentity | null> => {
    const info = await instanceInfo(webApi);
    // The defaults: the host of the address it announces, and the Openlive logo.
    const url = new URL(info.iconUrl ?? '/icon-512.png', window.location.origin);
    const name = info.name === url.hostname ? null : info.name;
    const icon = url.pathname === '/icon-512.png' ? null : url.pathname;
    return keep({ name, icon });
  },
  initialData: () => remembered()?.identity,
  initialDataUpdatedAt: () => remembered()?.at,
  retry: false,
  staleTime: 5 * 60_000,
});

export const useAppName = (): string => useQuery(instanceIdentityQuery).data?.name ?? APP_NAME;

/** After the admin changes it here, without waiting for the caches. */
export function setInstanceIdentity(next: InstanceIdentity): void {
  queryClient.setQueryData(instanceIdentityQuery.queryKey, keep(next));
}

/** Remembers it for the next visit and the service worker, and shows it in the tab. */
function keep({ name, icon }: InstanceIdentity): InstanceIdentity | null {
  const identity = name || icon ? { name, icon } : null;
  try {
    localStorage.setItem(KEY, JSON.stringify({ identity, at: Date.now() }));
  } catch {
    // Asked again on the next visit.
  }
  void tellServiceWorker(identity).catch(() => undefined);
  showInTab(identity);
  return identity;
}

/** Shared with public/sw.js, which has no localStorage: what a notification falls back to. */
async function tellServiceWorker(identity: InstanceIdentity | null): Promise<void> {
  if (!('caches' in window)) return;
  await (await caches.open('openlive-instance')).put('/instance', Response.json(identity));
}

let ownIcons: Element[] | undefined;

/**
 * The tab's title and icon, and the name an iPhone offers in Add to Home Screen. Its icon and the
 * manifest come from the server (apps/api/src/web-identity.ts).
 */
function showInTab(identity: InstanceIdentity | null): void {
  document.title = identity?.name ?? APP_NAME;

  const title = 'apple-mobile-web-app-title';
  document.head.querySelector(`meta[name="${title}"]`)?.remove();
  if (identity?.name) {
    document.head.append(
      Object.assign(document.createElement('meta'), { name: title, content: identity.name }),
    );
  }

  ownIcons ??= [...document.head.querySelectorAll('link[rel="icon"]')];
  for (const link of document.head.querySelectorAll('link[rel="icon"]')) link.remove();
  document.head.append(
    ...(identity?.icon
      ? [Object.assign(document.createElement('link'), { rel: 'icon', href: identity.icon })]
      : ownIcons),
  );
}

/** Before the first paint, with what the last visit learned. */
export function showRememberedIdentity(): void {
  const identity = remembered()?.identity;
  if (identity) showInTab(identity);
}
