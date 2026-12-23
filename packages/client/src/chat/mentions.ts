// SPDX-License-Identifier: AGPL-3.0-only
import type { ChatMessage, MentionPerson, Role } from '@openlive/protocol';

// The list of people a writer picks from after an @ (docs/PROTOCOL.md 7.6), for the web and the
// app. The room answers with everyone who may enter it; until it does, and with a room before
// 1.28, the list is the people this client already knows.

/** The room's answer to chat.people. */
export interface FoundPeople {
  query: string;
  people: readonly MentionPerson[];
  more: boolean;
}

/** Someone the client knows by name: present in the room, or the author of a loaded message. */
export interface KnownPerson {
  userId: string;
  name: string;
  avatarUrl?: string | null | undefined;
}

export interface MentionOption extends KnownPerson {
  present: boolean;
  /** Set when someone else in the list has the same name: what tells them apart. */
  twin?: { role: Role; since: number };
}

/** Lower case without accents, as the room searches. */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** Those whose name holds the query: the ones in the room first, then where a word starts with it. */
function search<T extends { name: string; present: boolean }>(people: T[], query: string): T[] {
  const q = fold(query);
  const rank = (p: T) => (p.present ? 0 : 2) + (` ${fold(p.name)}`.includes(` ${q}`) ? 0 : 1);
  return people.filter((p) => fold(p.name).includes(q)).sort((a, b) => rank(a) - rank(b));
}

/** Whether an answer also holds everyone a (longer) query would find. */
export const answers = (found: FoundPeople | null, query: string): found is FoundPeople =>
  found !== null &&
  (found.query === query || (!found.more && fold(query).startsWith(fold(found.query))));

/** Who to offer for what was typed after the @, the ones in the room first. */
export function mentionOptions(
  found: FoundPeople | null,
  known: readonly KnownPerson[],
  present: ReadonlySet<string>,
  query: string,
  selfId: string | null,
  limit: number,
): MentionOption[] {
  // "@ " is not the start of a name, and "@Ana " no longer matches an Ana that was just picked.
  if (query.startsWith(' ')) return [];
  if (!answers(found, query)) {
    const others = known.filter((p) => p.userId !== selfId && p.name.trim() !== '');
    return search(
      others.map((p) => ({ ...p, present: present.has(p.userId) })),
      query,
    ).slice(0, limit);
  }
  const names = new Map<string, number>();
  for (const p of found.people) {
    names.set(fold(p.displayName), (names.get(fold(p.displayName)) ?? 0) + 1);
  }
  return search(
    found.people.map((p) => ({
      userId: p.userId,
      name: p.displayName,
      avatarUrl: p.avatarUrl,
      present: p.present,
      ...((names.get(fold(p.displayName)) ?? 0) > 1
        ? { twin: { role: p.role, since: p.since } }
        : {}),
    })),
    query,
  ).slice(0, limit);
}

/** The people a message mentions, by the names the room sent, else the ones the reader knows. */
export function mentionedPeople(
  message: Pick<ChatMessage, 'mentions' | 'mentionNames'>,
  known: readonly KnownPerson[],
): { userId: string; name: string }[] {
  return message.mentions.flatMap((userId) => {
    const name =
      message.mentionNames?.find((m) => m.userId === userId)?.displayName ??
      known.find((p) => p.userId === userId)?.name;
    return name ? [{ userId, name }] : [];
  });
}
