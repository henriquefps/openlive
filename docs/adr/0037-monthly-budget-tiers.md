# 0037. Monthly usage budget tiers instead of "free tier or alerts"

- Status: Accepted
- Date: 2026-10-27
- Source: Henrique's request of 2026-10-27 (task B1); PLANO.md §15 brakes 2–4; refines ADR 0005
  and ADR 0024

## Context

Until now the quota the brakes acted on was always Cloudflare's free tier (1,000 GB a month), and
the admin's only choice was what happens at 100 %: block new streams or alerts only. A serious
instance that is happy to pay for, say, 1,500 GB a month had no way to say so: it either blocked at
the free tier or gave up the block altogether.

## Decision

The admin picks a **monthly limit** (`budget` in `platform_settings`):

- **Free tier**, 1,000 GB (default); **presets** of 1,500, 2,000 and 5,000 GB; **custom**, a whole
  number of GB from 1 to 100,000 (the admin may type a monthly US$ amount instead, converted at
  US$ 0.05 per GB above the free 1,000 GB; the GB are stored); or **unlimited**.
- The 70 / 90 / 100 % warnings, economy mode (above 90 %) and the block are relative to the
  **chosen limit**. The block keeps its safety margin (95 % of the estimate) and the grace period
  for running streams, and the admin still chooses block or alerts only at 100 %.
- Economy mode can be turned off (`autoEconomy`).
- A **separate, mandatory notice** appears the moment usage passes the free tier, with the cost so
  far for the platform admin, whatever the limit (ADR 0024 holds in every option).
- **Unlimited** never blocks and never warns at a percentage; it still shows the free-tier notice
  and the cost.
- The admin overview adds a **projection** to the end of the billing cycle: the usage the brakes
  act on (the larger of the estimate and the real usage), divided by the elapsed fraction of the
  cycle (at least one day). In block mode the projection stops at the limit.

The old `quota` key (block or alerts only, the cycle day, the overheads) is read as a free-tier
budget until the settings are next saved, which writes `budget` and deletes `quota`.

## Consequences

- Every limit shows its maximum monthly cost and how many full-stream hours fit at the platform
  ceilings, with the calculator's formula (`@openlive/usage`).
- `/api/me` now carries the limit (a setting, not usage) and the free-tier code to every user, and
  the cost so far to the platform admin only.
- Economy mode is still a reported state (`economyMode`); enforcing it in the room is unchanged by
  this decision.
