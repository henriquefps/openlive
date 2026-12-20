# 0031. Viewer slots are WebSocket leases (`slot.*`) instead of `watch`/`unwatch`

- Status: Accepted
- Date: 2026-10-27
- Source: `docs/PROTOCOL.md` §7.3 and PR #9 (deviates from PLANO.md §11 "WebSocket da sala")

## Context

PLANO.md §6.4.6 describes the viewer slot as a lease with a heartbeat, released about 30 s after
the viewer disappears, and §11 lists `watch { streamId }` / `unwatch { streamId }` to register a
viewer and renew the lease, plus `stream.full` for a full stream. Writing protocol 1.0 needed an
explicit slot id that the Worker can check before creating the SFU receiving session (§11 "Proxy do
SFU", step 3).

## Decision

Protocol 1.0 names the lease explicitly:

- `slot.request { streamId }` → `slot.granted { slotId, streamId, expiresAt, leaseMs }` or
  `error viewer_limit_reached { limit, used }` (this replaces `stream.full`);
- the client passes `slotId` to `POST /api/rtc/rooms/:id/subscribe`, which checks it with the
  `RoomDO`;
- `slot.renew { slotId }` every `leaseMs / 3` (lease 30 s) → `slot.renewed`;
- `slot.release` / `slot.released { reason }`; closing the socket releases all its slots.

The queue (`queue.*`) follows a full-stream error.

## Consequences

- PLANO.md §11 should be updated to these names once accepted; until then `docs/PROTOCOL.md` is the
  contract. Done on 2026-10-27: PLANO.md §11 now uses the `slot.*` / `queue.*` names and points to
  `docs/PROTOCOL.md` as the contract.
- Same behaviour as the plan (lease, ~30 s release, one slot per watched stream); only the message
  names and the explicit `slotId` change.
- The reasoning comes from the protocol PR, not from the plan.
