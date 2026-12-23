// SPDX-License-Identifier: AGPL-3.0-only
import type { ChatRetentionDays } from '@openlive/protocol';

// Text chat rules that need no state (PLANO-VOZ-TEXTO-E-CAMERA.md 11, docs/PROTOCOL.md 7.6).

/** Longest message, in code points after trimming. */
export const CHAT_MAX_CHARS = 2_000;
/** Sends and edits per person per window. */
export const CHAT_RATE_MAX = 30;
export const CHAT_RATE_WINDOW_MS = 60_000;
export const CHAT_PAGE_DEFAULT = 50;
/** welcome.chat and the room list count unread messages up to this. */
export const CHAT_UNREAD_CAP = 100;
/** Default retention, and the platform's ceiling (PLANO-VOZ-TEXTO-E-CAMERA.md 9, question 6). */
export const DEFAULT_CHAT_RETENTION_DAYS: ChatRetentionDays = 30;
export const MAX_CHAT_RETENTION_DAYS: ChatRetentionDays = 90;
export const CHAT_RETENTION_OPTIONS: readonly ChatRetentionDays[] = [0, 7, 30, 90];
const MAX_MENTIONS = 50;
const DAY_MS = 86_400_000;

export const isRetention = (value: unknown): value is ChatRetentionDays =>
  CHAT_RETENTION_OPTIONS.includes(value as ChatRetentionDays);

export const retentionMs = (days: number): number => days * DAY_MS;

// C0 and C1 controls except tab and newline, and the bidi overrides that can disguise a link.
// eslint-disable-next-line no-control-regex -- removing control characters is the point
const UNWANTED = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

/**
 * The text as stored: line breaks normalized, unwanted control characters removed, trimmed. The
 * caller checks it is not empty and not above CHAT_MAX_CHARS.
 */
export function normalizeText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(UNWANTED, '').trim();
}

export const charCount = (text: string): number => [...text].length;

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);

/** Lower case without accents: how names are searched. */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** Whether the text has an @ that could start a name: not the one inside an e-mail address. */
export const mayMention = (text: string): boolean => /(?<![\p{L}\p{N}_])@\S/u.test(text);

/**
 * People whose name holds `query`, for the list a writer picks from: whoever is in the room first,
 * then the names with a word that starts with it, then by name.
 */
export function searchPeople<T extends { displayName: string }>(
  people: readonly T[],
  query: string,
  isPresent: (person: T) => boolean,
): T[] {
  const q = fold(query);
  return people
    .map((person) => ({ person, name: fold(person.displayName) }))
    .filter(({ name }) => name.includes(q))
    .map((x) => ({
      ...x,
      rank: (isPresent(x.person) ? 0 : 2) + (` ${x.name}`.includes(` ${q}`) ? 0 : 1),
    }))
    .sort((a, b) => a.rank - b.rank || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ person }) => person);
}

/**
 * The people `text` mentions with @name: a known person whose display name follows an @ (not
 * inside a word) and is not followed by a letter or digit, case-insensitive. Longer names win
 * where they overlap ("@Ana Maria" is Ana Maria, not Ana). The author is never mentioned. When
 * several people share the name it means the ones the writer `picked`, else the only one of them
 * the room has `seen`, else nobody.
 */
export function parseMentions(
  text: string,
  people: readonly { userId: string; displayName: string }[],
  authorId: string,
  picked: readonly string[] = [],
  seen: ReadonlySet<string> = new Set(),
): string[] {
  const lower = text.toLocaleLowerCase();
  const byName = new Map<string, string[]>();
  for (const { userId, displayName } of people) {
    const name = displayName.trim().toLocaleLowerCase();
    if (userId === authorId || name === '') continue;
    byName.set(name, [...(byName.get(name) ?? []), userId]);
  }
  const taken: [number, number][] = [];
  const found: string[] = [];
  for (const [name, ids] of [...byName].sort(([a], [b]) => b.length - a.length)) {
    let times = 0;
    for (let at = lower.indexOf(`@${name}`); at !== -1; at = lower.indexOf(`@${name}`, at + 1)) {
      const end = at + 1 + name.length;
      if (isWordChar(lower[at - 1]) || isWordChar(lower[end])) continue;
      if (taken.some(([s, e]) => at < e && end > s)) continue;
      taken.push([at, end]);
      times += 1;
    }
    if (times === 0) continue;
    const known = ids.filter((id) => seen.has(id));
    // Picked more often than written: some were deleted again, and the last ones stand.
    const chosen = picked.filter((id) => ids.includes(id)).slice(-times);
    if (chosen.length > 0) found.push(...chosen);
    else if (ids.length === 1) found.push(...ids);
    else if (known.length === 1) found.push(...known);
    if (found.length >= MAX_MENTIONS) break;
  }
  return found.slice(0, MAX_MENTIONS);
}
