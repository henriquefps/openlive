# 0069. The web app has the instance's name and icon

- Status: Accepted
- Date: 2026-12-24
- Source: Henrique's request on 2026-12-24; amends ADRs 0064 and 0065, builds on ADRs 0044, 0047 and 0066

## Context

The web app showed the instance's name and icon only to people who were signed out (ADR 0065). On an
iPhone the web app is the only app, so there an instance had no face at all. What a phone installs
comes from two static files, `/manifest.webmanifest` and `/apple-touch-icon.png`, which Cloudflare
served without running the Worker.

## Decision

- **Four places have them:** the browser's tab, the top bar for a signed-in person, the installed app,
  and notifications (the icon, and the title of a message without one). With only one of them set, the
  other stays Openlive's. The home page keeps the Openlive name and the server's version.
- **The Worker answers the two install files, at the addresses they always had.** Without a name and an
  icon it returns the build's own. The manifest keeps its `id`, `start_url` and `scope`, so an installed
  app stays the same app, with its notifications. A new icon has a new address in the manifest, which is
  what makes Chrome look at it again.
- **The manifest says what each picture is.** Its type and size are read from its first bytes at upload
  and kept with the name. For an icon stored without them, the first request for the manifest reads the
  bucket once and keeps the answer. A JPEG gets its type and no size.
- **Pages stay static.** The page asks `/.well-known/openlive.json`, as the sign-in page did, and sets
  the title, the tab's icon and the name an iPhone offers. It remembers the answer, so the next visit
  opens with it. The service worker reads the same answer from a cache of its own.
- **The admin's browser makes the shapes a phone wants** when it uploads the icon, both opaque PNG: the
  whole picture at 192 pixels for an iPhone, and for Android, which cuts a circle or another shape out, a
  384-pixel one with the picture inside the middle 80 % on its own background colour. An icon uploaded
  before this has no shapes: the picture itself is used until the admin chooses it again.

Rejected: writing the name into every page, because each page view would run the Worker; Cloudflare
Images for the shapes, because every instance would depend on one more product.

## Consequences

- Two more addresses run the Worker. Each answer is kept by the browser for five minutes:

  | Request                        | When                                        | Database | Bucket |
  | ------------------------------ | ------------------------------------------- | -------- | ------ |
  | `/.well-known/openlive.json`   | a page, once in 5 min                       | 2 reads  | 0      |
  | `/manifest.webmanifest`        | the browser, once in 5 min                  | 1 read   | 0      |
  | `/apple-touch-icon.png`        | an iPhone, or a notification, once in 5 min | 1 read   | 1 read |
  | `/api/instance/icon/<version>` | once per icon and browser                   | 0        | 1 read |

  After the first one, a visit costs at most three Worker requests, four database reads of one row and one
  bucket read. Other pages opened within
  five minutes cost none. No Durable Object is involved.

- A change shows in five minutes at the next visit, or when a tab is looked at again. An installed app
  follows the system: Chrome checks on its own schedule and may ask the person, and an iPhone keeps
  what it had on the day it was installed.
- The service worker no longer keeps the manifest, which would be one visit old.
- An instance whose own copy of `wrangler.jsonc` lacks the new `assets` lines keeps the Openlive name
  and icon in the installed app; the rest works.
