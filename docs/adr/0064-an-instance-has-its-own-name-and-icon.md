# 0064. An instance has its own name and icon

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; builds on ADR 0049

## Context

Every instance announced its host as its name and the same picture as its icon, so two servers looked
alike in the app. The app also read both only once, when the server was added, and the picture's
address never changed, so a phone could show an old logo for months.

## Decision

- **The platform admin names the instance and uploads an icon** in the web admin. Both are optional;
  the defaults are the host and the Openlive logo. They are kept in D1 (one row) and in the private
  bucket, and announced in `/.well-known/openlive.json`.
- **A new icon has a new address,** so a phone never mistakes an old picture for the current one. The
  app reads the name and address again whenever it opens.
- **The Openlive logo comes with the app.** The default needs no network and follows the app's version.
- **A name proves nothing.** Any admin can type any name, so the app shows the address where people
  decide to trust a server (adding it, its sign-in, the list), and next to the name wherever two
  servers on the phone share one.
- **Only pictures:** PNG, JPEG or WebP, checked by their first bytes, at most 512 KiB, served by the
  instance as what they are. The app loads an icon only from the server it belongs to.
- **The web app keeps the Openlive name and logo.** Superseded by ADR 0069.

## Consequences

- Each opening of the app costs one Worker request and two small D1 reads per server on the phone, at
  most once a minute, and no Durable Object request.
- The Android app before this version keeps the picture and name from when the server was added.
- A server could answer its icon's address with a redirect elsewhere. In the app Android's image
  loader follows it, as for any picture; for notifications the app does not.
