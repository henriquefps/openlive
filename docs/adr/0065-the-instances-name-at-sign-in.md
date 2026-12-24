# 0065. The web's sign-in says which server it is

- Status: Accepted
- Date: 2026-12-23
- Source: Henrique's request on 2026-12-23; refines ADR 0064

## Context

ADR 0064 gave each instance a name and an icon, for the app, and kept the Openlive name and logo in
the web app. A signed-out person who opens a link sees the same page on every instance and has to
read the address bar to know which server they are about to enter.

## Decision

- **The pages a signed-out person sees show the instance's name and icon with its address:** the
  sign-in page, which is also where an invite and a room's code lead, and the page the sign-in link
  opens.
- **The address is always there** and comes from the browser. A name proves nothing (ADR 0064).
- **Without a name and an icon the pages stay as they are.** With only one of them, the address or
  the Openlive logo takes the other's place.
- **Inside the app** the header, the page title and the installed app keep the Openlive name and
  logo, as in ADR 0064. Superseded by ADR 0069.

## Consequences

- A signed-out visit costs one more Worker request and two small D1 reads. The answer may be five
  minutes old, so a new name takes that long to show.
- The block appears once the answer arrives, so the page moves down a little on an instance that has
  a name or an icon.
