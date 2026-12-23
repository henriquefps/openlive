# 0068. Anyone who may enter a room can be mentioned in its chat

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; builds on ADRs 0044, 0063 and 0066

## Context

A mention counted only for someone the room had seen connect, and the lists of both apps offered only
people connected at that moment. So the push of a mention (ADR 0063, 0066) could not reach the person
it serves most: the one who is away, or never opened the room. The room knows its connections; who
may enter it is in D1.

## Decision

- **Whoever may enter can be mentioned,** by the same `can('room.view')` that lets them in and that
  picks who gets a push (`apps/api/src/room/mentionable.ts`).
- **The room answers the list** (`chat.people` on its socket, protocol 1.28), so the list and the
  resolving of names use one source. The clients ask while an @name is typed.
- **The client says whom it picked.** Two people can share a display name, and the text only has the
  name. A shared name written by hand means the only one of them the room knows, or nobody: a
  notification to the wrong person is worse than none.
- **Someone let into one room, without belonging to its space, is offered only the people the room
  knows.** The space's member list is closed to them, and a search over it would open it.
- **Within ADR 0044.** Only a message with an `@name` reads D1. The room keeps the list in memory for a
  minute, drops it when someone's access changes, and asks again only about the people a message
  mentions. Nothing is written per message; someone new to the room is written once, by name, when
  first mentioned, so that readers can see the mention highlighted.
- **D1 failing does not stop the chat:** after an error, or 3 s, only the people the room knows count.
- Messages of a room are stored in the order they arrive, also when one waits for D1.

Rejected: a REST route for the list (a Worker request, a session and an access check each time, and a
second place to decide who counts); keeping the space's members in each room (Durable Object writes
for every change, in every room).

## Consequences

- In a space of 300 people, the first `@name` in a minute reads about 1,200 D1 rows (four per person),
  the next ones 6, a message without one none. Workers Free allows 5 million a day.
- Someone who just joined the space may take up to a minute to appear in the list of a room in use.
  Someone removed goes at once.
- A shared name written by hand that used to reach one of the two at random now reaches nobody.

## Evidence

- `apps/api/test/chat-mentions.test.ts` (who is offered, who is told, shared names, the cost).
