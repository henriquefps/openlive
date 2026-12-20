# 0009. Full stream: a queue, with members ahead of guests

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 9; §6.4.6

## Context

Every stream has a viewer limit (ADR 0013). Someone who arrives when it is full needs a way in
other than retrying.

## Decision

When a stream is full, the viewer sees "Stream full (6/6)" and can join a **queue**. When a slot
frees, the first in line is notified and has **30 s** to accept before the offer passes to the
next. **Members go before guests**; within the same role, first come, first served.

## Consequences

- The `RoomDO` keeps the queue; because a Durable Object handles one event at a time, ordering and
  counting are exact.
- A dedicated sound tells the person a slot opened (ADR 0022).
- The plan does not explain why members get priority beyond the member/guest roles themselves.
