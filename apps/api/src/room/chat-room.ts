// SPDX-License-Identifier: AGPL-3.0-only
import {
  type ChatSummary,
  ErrorCode,
  type ErrorPayload,
  type MentionName,
  type Message,
  type MessageId,
  type MessageType,
  type PayloadOf,
  type Role,
  type RoomSettings,
} from '@openlive/protocol';
import { canDeleteChatAs, canWriteChatAs } from '../auth/can';
import { STREAM_ONLY } from './capabilities';
import {
  CHAT_MAX_CHARS,
  CHAT_PAGE_DEFAULT,
  CHAT_RATE_MAX,
  CHAT_RATE_WINDOW_MS,
  CHAT_UNREAD_CAP,
  charCount,
  DEFAULT_CHAT_RETENTION_DAYS,
  mayMention,
  normalizeText,
  parseMentions,
  retentionMs,
  searchPeople,
} from './chat';
import { ChatStore, messageId, seqOf, toMessage } from './chat-store';
import type { Mentionable } from './mentionable';
import type { Attachment } from './types';

// The room's text chat (PLANO-VOZ-TEXTO-E-CAMERA.md 11, docs/PROTOCOL.md 7.6). The RoomDO owns the
// sockets and hands chat messages here after its checks (web connection, text capability); this
// class owns the chat's tables and rules, and reaches the sockets through ChatHost.

/** Client messages of the text chat: web only, and need the text capability. */
export const CHAT_MESSAGES: ReadonlySet<MessageType> = new Set<MessageType>([
  'chat.send',
  'chat.edit',
  'chat.delete',
  'chat.history',
  'chat.read',
  'chat.people',
]);

/** What a deleted account's messages become (DELETE /api/admin/users/:userId). */
export type ChatErase = 'delete' | 'anonymize';

/** What the chat needs from the RoomDO. */
export interface ChatHost {
  settings(): RoomSettings | null;
  send<T extends MessageType>(ws: WebSocket, type: T, payload: PayloadOf<T>, id?: MessageId): void;
  /** To every web connection but `except`. */
  broadcastWeb<T extends MessageType>(type: T, payload: PayloadOf<T>, except?: WebSocket): void;
  sendError(ws: WebSocket, error: ErrorPayload, id?: MessageId): void;
  forbidden(ws: WebSocket, id?: MessageId): void;
  /** A present user's current role, or null when they are not connected. */
  roleOf(userId: string): Role | null;
  /** The user wrote here for the first time: the Worker records it (account deletion). */
  recordAuthor(userId: string): Promise<void>;
  /** Everyone who may enter the room now, or those of `userIds` who may (D1, ADR 0068). */
  mentionable(userIds?: readonly string[]): Promise<Mentionable[]>;
  presentIds(): ReadonlySet<string>;
  /** The hub notice for a mention, to the user's web tabs. */
  notifyMention(userId: string, authorId: string): Promise<void>;
  /** The push of a mention, to the phones and browsers of the people mentioned (ADR 0063, 0066). */
  pushMentions(userIds: string[], authorId: string, messageId: string, text: string): void;
}

type ChatMessageIn = Extract<
  Message,
  {
    type: 'chat.send' | 'chat.edit' | 'chat.delete' | 'chat.history' | 'chat.read' | 'chat.people';
  }
>;

/** How long the list of who can be mentioned is kept: each reading is D1 rows per person. */
const EVERYONE_TTL_MS = 60_000;
/** D1 slower than this does not hold the chat up: only people the room has seen count then. */
const EVERYONE_WAIT_MS = 3_000;
const PEOPLE_MAX = 50;

const inTime = <T>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('D1 took too long')), EVERYONE_WAIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

export class RoomChat {
  readonly store: ChatStore;
  /** Who can be mentioned, as last read. In memory: a room that sleeps reads it again. */
  private everyone: { people: Mentionable[]; at: number } | null = null;
  /** Writes wait for the one before: reading who is mentioned must not let a later one pass it. */
  private writing: Promise<void> = Promise.resolve();

  constructor(
    sql: SqlStorage,
    private readonly host: ChatHost,
  ) {
    this.store = new ChatStore(sql);
  }

  async onMessage(ws: WebSocket, me: Attachment, msg: ChatMessageIn): Promise<void> {
    switch (msg.type) {
      case 'chat.send':
        return this.inOrder(() => this.onSend(ws, me, msg.payload, msg.id));
      case 'chat.edit':
        return this.inOrder(() => this.onEdit(ws, me, msg.payload, msg.id));
      case 'chat.delete':
        return this.inOrder(() => this.onDelete(ws, me, msg.payload.messageId, msg.id));
      case 'chat.history':
        return this.onHistory(ws, msg.payload, msg.id);
      case 'chat.read':
        return this.onRead(ws, me, msg.payload.messageId, msg.id);
      case 'chat.people':
        return this.onPeople(ws, me, msg.payload.query, msg.id);
    }
  }

  /** A connection completed its hello: the room knows them by name (mentions). */
  connected(me: Attachment): void {
    this.store.rememberPerson(me.userId, me.displayName);
  }

  /** welcome.chat for a user. */
  summary(userId: string): ChatSummary {
    const read = this.store.readSeq(userId);
    return {
      unread: this.store.unread(userId, CHAT_UNREAD_CAP),
      ...(read !== null ? { lastReadId: messageId(read) } : {}),
    };
  }

  /** Unread messages for the space's room list. */
  unread(userId: string): number {
    return this.store.unread(userId, CHAT_UNREAD_CAP);
  }

  /** Unread messages, and how many of them mention the user, for the app's summary. */
  counts(userId: string): { unread: number; mentions: number } {
    return {
      unread: this.store.unread(userId, CHAT_UNREAD_CAP),
      mentions: this.store.unreadMentions(userId, CHAT_UNREAD_CAP),
    };
  }

  /** Who mentions the user in a message, and its text; null when it is gone or no longer does. */
  mention(id: string, userId: string): { userName: string; text: string } | null {
    const seq = seqOf(id);
    const row = seq === null ? null : this.store.message(seq);
    if (!row?.mentions.includes(userId)) return null;
    return { userName: row.author_name, text: row.text };
  }

  /** Removed, banned or lost access: no longer mentionable here. */
  forget(userId: string): void {
    this.store.forgetPerson(userId);
    this.accessChanged();
  }

  /** Someone may enter, or no longer may: who can be mentioned is read again. */
  accessChanged(): void {
    this.everyone = null;
  }

  /** The last connection left: with no history, the chat goes (PLANO-VOZ-TEXTO 11). */
  emptied(): void {
    if (this.retentionDays() === 0) this.store.clear();
  }

  /** The room ended (quick room expiry, archive, delete): its chat goes with it. */
  ended(): void {
    this.store.clear();
  }

  /** When the oldest message expires, for the room's alarm; null when nothing will. */
  nextDeadline(): number | null {
    const days = this.retentionDays();
    if (days === 0) return null;
    const oldest = this.store.oldestCreatedAt();
    return oldest === null ? null : oldest + retentionMs(days);
  }

  /** The alarm: messages older than the retention go, without telling anyone. */
  sweep(now: number): void {
    const days = this.retentionDays();
    // Up to and including the deadline nextDeadline gave, so none is left due after the sweep.
    if (days > 0) this.store.deleteBefore(now - retentionMs(days) + 1);
  }

  /** Account deletion: the user's messages are deleted (and everyone told) or anonymized. */
  erase(userId: string, mode: ChatErase): number {
    if (mode === 'anonymize') return this.store.anonymizeAuthor(userId);
    const seqs = this.store.deleteAuthor(userId);
    for (const seq of seqs) this.host.broadcastWeb('chat.deleted', { messageId: messageId(seq) });
    return seqs.length;
  }

  private retentionDays(): number {
    return this.host.settings()?.chatRetentionDays ?? DEFAULT_CHAT_RETENTION_DAYS;
  }

  private mayWrite(me: Attachment): boolean {
    const settings = this.host.settings();
    return canWriteChatAs(
      me.role,
      settings?.capabilities ?? STREAM_ONLY,
      settings?.guestsCanWrite ?? true,
    ).allowed;
  }

  /** The text to store, or null after sending the error. Also takes from the rate limit. */
  private accept(ws: WebSocket, me: Attachment, raw: string, id?: MessageId): string | null {
    if (!this.mayWrite(me)) {
      this.host.sendError(ws, { code: ErrorCode.ChatWriteNotAllowed }, id);
      return null;
    }
    const text = normalizeText(raw);
    if (text === '') {
      this.host.sendError(ws, { code: ErrorCode.InvalidMessage, path: '/payload/text' }, id);
      return null;
    }
    if (charCount(text) > CHAT_MAX_CHARS) {
      this.host.sendError(ws, { code: ErrorCode.ChatMessageTooLong, limit: CHAT_MAX_CHARS }, id);
      return null;
    }
    const wait = this.store.takeRate(me.userId, Date.now(), CHAT_RATE_MAX, CHAT_RATE_WINDOW_MS);
    if (wait !== null) {
      this.host.sendError(ws, { code: ErrorCode.RateLimited, retryAfterMs: wait }, id);
      return null;
    }
    return text;
  }

  private inOrder(write: () => void | Promise<void>): Promise<void> {
    const done = this.writing.then(write);
    this.writing = done.catch(() => undefined);
    return done;
  }

  /** Who `me` can mention: all who may enter, or null when D1 does not answer. */
  private async peopleFor(
    me: Attachment,
  ): Promise<{ people: Mentionable[]; fresh: boolean } | null> {
    const now = Date.now();
    let known = this.everyone;
    // Without the writer in it, the list is older than their access.
    const fresh =
      !known ||
      now - known.at > EVERYONE_TTL_MS ||
      !known.people.some((p) => p.userId === me.userId);
    if (fresh) {
      try {
        known = { people: await inTime(this.host.mentionable()), at: now };
      } catch (err) {
        console.error('chat: who can be mentioned could not be read', err);
        return null;
      }
      this.everyone = known;
    }
    const people = known?.people ?? [];
    if (people.find((p) => p.userId === me.userId)?.inSpace) return { people, fresh };
    // Let into this room alone, the space's member list is closed to them: only who the room knows.
    const seen = new Set(this.store.people().map((p) => p.user_id));
    return { people: people.filter((p) => seen.has(p.userId)), fresh };
  }

  /** The people a text mentions. A text without an @name costs nothing. */
  private async mentions(text: string, me: Attachment, picked: string[]): Promise<string[]> {
    if (!mayMention(text)) return [];
    const seen = this.store
      .people()
      .map((p) => ({ userId: p.user_id, displayName: p.display_name }));
    const seenIds = new Set(seen.map((p) => p.userId));
    const all = await this.peopleFor(me);
    if (!all) return parseMentions(text, seen, me.userId, picked, seenIds);
    let found = parseMentions(text, all.people, me.userId, picked, seenIds);
    if (found.length > 0 && !all.fresh) {
      // The list may be a minute old: whoever cannot enter any more is not mentioned.
      const still = await inTime(this.host.mentionable(found)).catch(() => []);
      found = found.filter((id) => still.some((p) => p.userId === id));
    }
    for (const id of found) {
      const person = all.people.find((p) => p.userId === id);
      if (person) this.store.rememberPerson(id, person.displayName);
    }
    return found;
  }

  /** The names of the people some messages mention, as far as the room knows them. */
  private namesOf(rows: readonly { mentions: string[] }[]): (ids: string[]) => MentionName[] {
    if (rows.every((r) => r.mentions.length === 0)) return () => [];
    const names = new Map(this.store.people().map((p) => [p.user_id, p.display_name]));
    return (ids) =>
      ids.flatMap((userId) => {
        const displayName = names.get(userId);
        return displayName ? [{ userId, displayName }] : [];
      });
  }

  private async onPeople(
    ws: WebSocket,
    me: Attachment,
    query: string,
    id?: MessageId,
  ): Promise<void> {
    if (!this.mayWrite(me)) {
      return this.host.sendError(ws, { code: ErrorCode.ChatWriteNotAllowed }, id);
    }
    const all = await this.peopleFor(me);
    if (!all) return this.host.sendError(ws, { code: ErrorCode.InternalError }, id);
    const present = this.host.presentIds();
    const others = all.people.filter((p) => p.userId !== me.userId);
    const found = searchPeople(others, query, (p) => present.has(p.userId));
    const people = found.slice(0, PEOPLE_MAX).map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
      role: p.role,
      present: present.has(p.userId),
      since: p.since,
    }));
    this.host.send(ws, 'chat.peopleFound', { people, more: found.length > people.length }, id);
  }

  private async onSend(
    ws: WebSocket,
    me: Attachment,
    p: PayloadOf<'chat.send'>,
    id?: MessageId,
  ): Promise<void> {
    const text = this.accept(ws, me, p.text, id);
    if (text === null) return;
    const mentions = await this.mentions(text, me, p.mentions ?? []);
    const row = this.store.insert({
      user_id: me.userId,
      author_name: me.displayName,
      author_role: me.role,
      text,
      mentions,
      created_at: Date.now(),
    });
    // Your own message is read.
    this.store.markRead(me.userId, row.seq);
    const message = toMessage(row, this.namesOf([row])(mentions));
    this.host.send(ws, 'chat.message', { message, clientId: p.clientId }, id);
    this.host.broadcastWeb('chat.message', { message }, ws);
    if (mentions.length > 0) this.host.pushMentions(mentions, me.userId, message.id, text);
    const first = this.store.markWrote(me.userId);
    await Promise.all([
      ...(first ? [this.host.recordAuthor(me.userId)] : []),
      ...mentions.map((userId) => this.host.notifyMention(userId, me.userId)),
    ]);
  }

  private async onEdit(
    ws: WebSocket,
    me: Attachment,
    p: PayloadOf<'chat.edit'>,
    id?: MessageId,
  ): Promise<void> {
    const row = this.find(ws, p.messageId, id);
    if (!row) return;
    if (row.user_id !== me.userId) return this.host.forbidden(ws, id);
    const text = this.accept(ws, me, p.text, id);
    if (text === null) return;
    // Whoever it mentioned stays the one meant by a shared name.
    const mentions = await this.mentions(text, me, [...row.mentions, ...(p.mentions ?? [])]);
    const editedAt = Date.now();
    this.store.edit(row.seq, text, mentions, editedAt);
    const mentionNames = this.namesOf([{ mentions }])(mentions);
    const payload = {
      messageId: p.messageId,
      text,
      editedAt,
      mentions,
      ...(mentionNames.length > 0 ? { mentionNames } : {}),
    };
    this.host.send(ws, 'chat.edited', payload, id);
    this.host.broadcastWeb('chat.edited', payload, ws);
    // Only people newly mentioned hear about it.
    const added = mentions.filter((u) => !row.mentions.includes(u));
    if (added.length > 0) this.host.pushMentions(added, me.userId, p.messageId, text);
    await Promise.all(added.map((userId) => this.host.notifyMention(userId, me.userId)));
  }

  private onDelete(ws: WebSocket, me: Attachment, id_: string, id?: MessageId): void {
    const row = this.find(ws, id_, id);
    if (!row) return;
    // The author's role now if they are here, else as it was when they wrote; a removed account
    // counts as a guest.
    const authorRole: Role =
      row.user_id === null ? 'guest' : (this.host.roleOf(row.user_id) ?? row.author_role);
    const decision = canDeleteChatAs(
      me.role,
      me.userId,
      this.host.settings()?.capabilities ?? STREAM_ONLY,
      { userId: row.user_id ?? '', role: authorRole, invitedBy: null },
    );
    if (!decision.allowed) return this.host.forbidden(ws, id);
    this.store.softDelete(row.seq, Date.now());
    this.host.send(ws, 'chat.deleted', { messageId: id_ }, id);
    this.host.broadcastWeb('chat.deleted', { messageId: id_ }, ws);
  }

  private onHistory(ws: WebSocket, p: PayloadOf<'chat.history'>, id?: MessageId): void {
    // An unknown `before` (expired, or not ours) pages from the newest.
    const before = p.before === undefined ? null : seqOf(p.before);
    const { rows, hasMore } = this.store.page(before, p.limit ?? CHAT_PAGE_DEFAULT);
    const names = this.namesOf(rows);
    const messages = rows.map((row) => toMessage(row, names(row.mentions)));
    this.host.send(ws, 'chat.page', { messages, hasMore }, id);
  }

  private onRead(ws: WebSocket, me: Attachment, id_: string, id?: MessageId): void {
    const seq = seqOf(id_);
    // A message deleted meanwhile still marks what came before it as read.
    if (seq === null || seq > (this.store.latestSeqAny() ?? 0)) {
      return this.host.sendError(ws, { code: ErrorCode.ChatMessageNotFound, messageId: id_ }, id);
    }
    this.store.markRead(me.userId, seq);
    if (id) this.host.send(ws, 'ack', {}, id);
  }

  private find(ws: WebSocket, id_: string, id?: MessageId) {
    const seq = seqOf(id_);
    const row = seq === null ? null : this.store.message(seq);
    if (!row) {
      this.host.sendError(ws, { code: ErrorCode.ChatMessageNotFound, messageId: id_ }, id);
    }
    return row;
  }
}
