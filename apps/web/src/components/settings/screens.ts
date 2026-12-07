// SPDX-License-Identifier: AGPL-3.0-only
// Per-screen URLs of a settings list (/settings/<screen>, /admin/settings/<screen>): which segment
// is a known screen, and where an old one-page link (an anchor or a ?section= query) goes now.
// Pure, so the router's guards and the page use the same rules. API: ./index.ts.

/** Whether `segment` names one of `ids`, typed as that screen. */
export function isScreen<Id extends string>(
  ids: readonly Id[],
  segment: string | null | undefined,
): segment is Id {
  return segment != null && (ids as readonly string[]).includes(segment);
}

/** The screen a URL segment names, or null (absent, or not one of `ids`). */
export function screenOf<Id extends string>(
  ids: readonly Id[],
  segment: string | null | undefined,
): Id | null {
  return isScreen(ids, segment) ? segment : null;
}

/** The query parameters an old link may name a section with. */
const LEGACY_PARAMS = ['section', 'tab', 'screen'] as const;

/**
 * Where an old link to the one-page settings goes now: its anchor (`#devices`, with or without
 * the `#`) or its `?section=` / `?tab=` / `?screen=` value, looked up in `legacy` (old name →
 * screen) and then among the screens themselves. Case and a leading `settings-` are ignored, so
 * `#Settings-Devices` works too. Null when nothing matches: the list stays.
 */
export function legacyScreen<Id extends string>(
  ids: readonly Id[],
  legacy: Readonly<Record<string, Id>>,
  location: { hash?: string | undefined; search?: Record<string, unknown> | undefined },
): Id | null {
  const candidates = [location.hash, ...LEGACY_PARAMS.map((param) => location.search?.[param])];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const name = candidate
      .replace(/^#/, '')
      .trim()
      .toLowerCase()
      .replace(/^settings-/, '');
    if (!name) continue;
    const target = Object.hasOwn(legacy, name) ? legacy[name] : screenOf(ids, name);
    if (target) return target;
  }
  return null;
}
