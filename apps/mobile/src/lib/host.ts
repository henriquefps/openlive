// SPDX-License-Identifier: AGPL-3.0-only

/** A server's address as people type it: host and port, no scheme. */
export const hostOf = (origin: string): string => origin.replace(/^https?:\/\//, '');

interface Named {
  origin: string;
  name: string;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * How a server is called where only one line fits. A name is whatever its admin typed (ADR 0064),
 * so one that another server on this phone also uses gets its address.
 */
export function serverLabel(server: Named, all: readonly Named[]): string {
  const shared = all.some((o) => o.origin !== server.origin && sameName(o.name, server.name));
  return shared ? `${server.name} (${hostOf(server.origin)})` : server.name;
}

/** The line under a server's name: its address, unless the name is the address already. */
export const hostLine = (server: Named): string | undefined =>
  server.name === hostOf(server.origin) ? undefined : hostOf(server.origin);

/**
 * The icon the server's admin uploaded, or undefined: the app's own logo then. Only from the
 * server itself; the default picture every server announces is the logo the app already has.
 */
export function customIcon(origin: string, iconUrl: string | undefined): string | undefined {
  if (!iconUrl?.startsWith(`${origin}/`) || iconUrl === `${origin}/icon-512.png`) return undefined;
  return iconUrl;
}
