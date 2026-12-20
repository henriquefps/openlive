# 0006. License: AGPL-3.0

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 6; §17.3

## Context

Openlive is open source and meant to be self-hosted, and it is a network service: people use it
through the browser, never by receiving a copy of the server.

## Decision

The whole project (web, Worker and helper) is licensed **AGPL-3.0**. Anyone can use and deploy it;
whoever offers a modified version as a service must publish its code.

## Consequences

- Dependencies must be compatible: MIT, Apache-2.0 and LGPL are; GStreamer is LGPL (dynamic
  linking); GPL plugins such as x264 are compatible, but each packaged binary must be checked.
- A `LICENSE` file, license headers and a README section explaining what the AGPL means for
  deployers.
- Outside contributions need a contribution policy, decided before the repository goes public
  (§26 "Ainda em aberto" item 1). Decided on 2026-10-28: the DCO
  ([ADR 0042](0042-contributions-under-the-dco.md)).
- The plan does not compare AGPL with other licenses; the reasoning is only the service clause:
  with a plain GPL, a modified instance run for others would not have to share its code.
