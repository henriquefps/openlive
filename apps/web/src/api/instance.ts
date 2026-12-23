// SPDX-License-Identifier: AGPL-3.0-only
import { instanceInfo } from '@openlive/client';
import { queryOptions } from '@tanstack/react-query';
import { webApi } from './client.ts';

/** What the admin set (ADR 0064); null for each default. */
export interface InstanceIdentity {
  name: string | null;
  /** A path on this origin. */
  icon: string | null;
}

/** The instance's own name and icon, for whoever is not signed in yet; null when it has neither. */
export const instanceIdentityQuery = queryOptions({
  queryKey: ['instance'],
  queryFn: async (): Promise<InstanceIdentity | null> => {
    const info = await instanceInfo(webApi);
    // The defaults: the host of the address it announces, and the Openlive logo.
    const url = new URL(info.iconUrl ?? '/icon-512.png', window.location.origin);
    const name = info.name === url.hostname ? null : info.name;
    const icon = url.pathname === '/icon-512.png' ? null : url.pathname;
    return name || icon ? { name, icon } : null;
  },
  retry: false,
  staleTime: 5 * 60_000,
});
