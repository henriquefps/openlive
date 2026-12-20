# 0041. Openlive is a private alternative to Discord for groups

- Status: Accepted
- Date: 2026-10-28
- Source: Henrique's decision of 2026-10-28 (task P1); supersedes the "voice stays on Discord"
  line of PLANO.md §1 and §13; builds on ADR 0001, 0006, 0037

## Context

Openlive started as screen sharing only: PLANO.md §1 said "voice stays on Discord" and §13 kept
voice and text optional because "Discord already covers it". Voice (V1, #54 and #55), text chat
(T1, #56) and cameras in voice (V2, #57) are now merged, so a group can do in Openlive what it did
in a Discord server, minus a few things listed below.

Henrique's reasons for building it are privacy and ownership. A group on a social network lives
under that network's rules, which can change, and the network can ban the group or shut it down.
Discord's public Go Live tiers also list "HD video streaming" as a Nitro perk
([discord.com/nitro](https://discord.com/nitro), read 2026-10-27), while Openlive streams 1080p60
and 1440p60 at about 100 ms glass to glass with no subscription.

## Decision

Openlive is described as **a private alternative to Discord for groups of friends: rooms with
screen streams, voice, text and cameras, on a server you own.** The README, the architecture deck
and page, and PLANO.md §1 and §13 say so, with three reasons:

1. **Privacy.** The data stays in the group's own Cloudflare account. Nothing is recorded, there
   are no ads and no content scanning.
2. **Ownership and control.** Invite-only sign-up, the group's own roles, rules and bans. No
   platform decides what the group can do or whether it exists. The code is AGPL-3.0 and
   self-hosted.
3. **Quality without a subscription.** 1080p60 to 1440p60 (120 fps opt-in, ADR 0040) at about
   100 ms, for everyone in the group.

The honest limits below appear wherever the pitch does, at least briefly.

## Consequences

- **"Free" means Cloudflare's free tier**: 1,000 GB of Realtime egress a month. Above it Cloudflare
  bills (US$ 0.05 per GB), and the app warns and brakes at the monthly limit the admin picks
  (ADR 0037).
- **Cloudflare is a dependency.** It is a much smaller one than a social network: the account,
  the code and the data are the group's, and the code can be moved.
- **Not there yet**: direct messages, bots and integrations, push notifications (ADR 0022), a
  native mobile app (the PWA covers phones; ADR 0036 if one is built), large public communities.
  Openlive is for private groups.
- Docs make no measured claim that Openlive beats Discord (ADR 0035); the comparison is about
  what each offers, and Discord's tiers are cited without prices.
- "Censorship" is phrased as control, not as claims about any country.
- Voice and text are no longer "optional because Discord covers them": they stay per-room
  capabilities (PLANO-VOZ-TEXTO-E-CAMERA.md §0), now as part of the product's core.

## Evidence

[`docs/architecture/evidence.md`](../architecture/evidence.md), sections "What Openlive is" and
"Why Openlive (and its limits)".
