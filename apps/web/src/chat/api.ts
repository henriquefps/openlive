// SPDX-License-Identifier: AGPL-3.0-only
import { type QueryClient, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import { meQuery } from '../api/auth.ts';
import { type ChatActivity, chatActivity } from '@openlive/client';
import { webApi } from '../api/client.ts';
import { isWaitError } from '../api/query-client.ts';

// Unread chat messages for the space's room list and the navigation (docs/PROTOCOL.md 7.6). The
// room socket keeps the open room's count live; these refresh on focus, every two minutes and
// when a mention arrives (MentionNotices). After a 429 or do_quota_exceeded the two-minute
// refresh stops; focus and mentions still refresh.

const REFRESH_MS = 120_000;

export const chatUnreadKey = (spaceId: string) => ['space', spaceId, 'chatUnread'] as const;

export const chatUnreadQuery = (spaceId: string) =>
  queryOptions({
    queryKey: chatUnreadKey(spaceId),
    queryFn: () => chatActivity(webApi, spaceId),
    refetchInterval: (query) => (isWaitError(query.state.error) ? false : REFRESH_MS),
    staleTime: 30_000,
  });

/** Unread messages per room of a space. */
export function useChatUnread(spaceId: string): Record<string, number> {
  return useQuery(chatUnreadQuery(spaceId)).data?.rooms ?? {};
}

const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

function useEverySpace() {
  const me = useQuery(meQuery);
  const spaces = me.data?.memberships.map((m) => m.spaceId) ?? [];
  return useQueries({ queries: spaces.map((spaceId) => chatUnreadQuery(spaceId)) });
}

/** Unread messages in every space of the user, for the navigation. */
export function useTotalUnread(): number {
  return useEverySpace().reduce((total, { data }) => total + sum(data?.rooms ?? {}), 0);
}

/** Unread mentions in every space, for the app's icon; null until every space answered. */
export function useTotalMentions(): number | null {
  const spaces = useEverySpace();
  if (spaces.some(({ data }) => !data)) return null;
  return spaces.reduce((total, { data }) => total + sum(data?.mentions ?? {}), 0);
}

const unreadQueries = {
  predicate: (q: { queryKey: readonly unknown[] }) =>
    q.queryKey[0] === 'space' && q.queryKey[2] === 'chatUnread',
};

/** Counts again, in every space. */
export const refreshUnread = (queryClient: QueryClient) =>
  queryClient.invalidateQueries(unreadQueries);

/** This tab read a room's chat: nothing is unread there, without asking the server. */
export function roomRead(queryClient: QueryClient, roomId: string): void {
  const without = (counts: Record<string, number>) =>
    Object.fromEntries(Object.entries(counts).filter(([id]) => id !== roomId));
  queryClient.setQueriesData<ChatActivity>(unreadQueries, (data) =>
    data && (roomId in data.rooms || roomId in data.mentions)
      ? { rooms: without(data.rooms), mentions: without(data.mentions) }
      : data,
  );
}

export { unreadLabel } from '@openlive/client';

/** Rooms whose chat is open in this tab: their mentions show in the chat, not as a toast. */
const openChats = new Set<string>();

export function chatOpened(roomId: string): () => void {
  openChats.add(roomId);
  return () => openChats.delete(roomId);
}

export const isChatOpen = (roomId: string): boolean => openChats.has(roomId);
