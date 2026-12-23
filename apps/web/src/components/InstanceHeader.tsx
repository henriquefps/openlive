// SPDX-License-Identifier: AGPL-3.0-only
import { useQuery } from '@tanstack/react-query';
import { instanceIdentityQuery } from '../api/instance.ts';

/**
 * Which server this is, where someone is about to sign in (ADR 0065): the admin's name and icon,
 * always with the address, since a name proves nothing. Nothing on an instance that set neither.
 */
export function InstanceHeader() {
  const { data } = useQuery(instanceIdentityQuery);
  if (!data) return null;
  const { host } = window.location;
  return (
    <div className="flex min-w-0 items-center gap-3" data-testid="instance">
      <img
        src={data.icon ?? '/icon-192.png'}
        alt=""
        className="size-12 shrink-0 rounded-xl border object-cover"
      />
      <div className="flex min-w-0 flex-col">
        <p className="text-lg leading-snug font-semibold wrap-anywhere">{data.name ?? host}</p>
        {data.name && (
          <p className="text-[0.9375rem] text-muted-foreground wrap-anywhere">{host}</p>
        )}
      </div>
    </div>
  );
}
