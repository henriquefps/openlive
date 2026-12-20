# 0049. The mobile app signs in through the system browser with PKCE, to an app token

- Status: Accepted
- Date: 2026-10-28
- Source: Task A0 of PLANO-APP-MOBILE.md (§2.3, §8.1); builds on 0036 (React Native app) and on
  the security review's M2 (device tokens only on the helper's routes)

## Context

The mobile app (ADR 0036, PLANO-APP-MOBILE.md) connects to any instance, so it has no client
secret, no fixed server and no Universal Links / App Links (both need the domains fixed when the
app is built). It must sign in with the instance's own login (Discord or a magic link), in the
system browser (`ASWebAuthenticationSession`, Custom Tabs), never in a WebView. It then needs the
routes of a signed-in person, which the helper's device token cannot reach since M2.

PLANO-APP-MOBILE.md §2.3 left two ways open:

- **(a) Redirect to `openlive://`:** the login ends with a redirect to `openlive://auth?code=…`,
  and the app exchanges the code for a token, with PKCE (RFC 7636): the native-app pattern of
  RFC 8252. Needs a consent page and two routes on the instance.
- **(b) Device code, like the helper:** the app shows a code, opens `/link`, the person approves
  while signed in, and the app polls for the token. The routes exist already.

## Decision

**(a), the system browser with PKCE, returning to `openlive://auth`.** It is the smoother login on a
phone: one tap on Allow and the browser hands control back to the app, where (b) means reading a
code on one screen, approving on another, and the app polling. The device flow stays the helper's,
unchanged.

- **`/app/authorize`** is a page of the web app behind the normal login, which keeps the whole
  query through the round trip (`returnTo`, now up to 1024 characters). The client is the constant
  `openlive-mobile` and the redirect URI the constant `openlive://auth`, both compared exactly;
  only `S256`; `state` required. A request that does not match gets an error page, never a
  redirect. The page names the device ("Allow 'Openlive' on <device_name> to use your account on
  <instance>?") and sends the browser on with `location.href`: a custom-scheme navigation, which
  the CSP's `form-action` and `connect-src` do not govern, so the CSP is unchanged.
- **The code** is single use (the first exchange consumes it, right or wrong), lives 2 minutes, and
  is bound to the client, the redirect URI and the challenge. Exchanges are rate-limited per IP.
- **App tokens** are a new credential, apart from sessions and device tokens: a D1 table
  (`app_tokens`) holding only the SHA-256, the device name, `last_used_at` and a sliding 90-day
  expiry. The prefix `ola_` tells them from device tokens without a second lookup. They are
  listed in Settings → Sessions ("Openlive app · <device>", last used) and revocable there or by
  the app (`DELETE /api/app/token`); revoking closes the app's hub, space and room sockets (4001).
- **The app is its user, with the same `can()` rules, but never the platform admin.** For an app
  token, `isPlatformAdmin` reads `false`: `/api/admin/*` answers 403 and a suspended space stays
  closed. The plan keeps the platform's administration on the web (PLANO-APP-MOBILE.md §4), and a
  phone is the device most easily lost, so v1 takes the smaller risk. Allowing admin-lite views
  later is an additive change.
- **Sockets use single-use tickets** (`POST /api/app/ws-ticket`, 60 s, `?ticket=` on the URL):
  React Native's WebSocket does not send custom headers the same way on iOS and Android, while a
  query string always works. The bearer header is accepted on the upgrade as well.
- **CSRF:** a request with an app token and no session cookie skips the Origin check (the app is
  not a browser, and no site can make a browser add an Authorization header without a preflight
  this API never answers). With a cookie, the full check applies.
- **`/.well-known/openlive.json`** describes the instance before any login: name (the host name
  until instances can be named), icon, version, commit, the accepted protocol range and feature
  names. Public, cacheable, no personal data.

## Consequences

- Protocol 1.18 (additive): the REST bodies, the error code `app_code_invalid`, `?ticket=` and the
  `kind` of the sessions list (docs/PROTOCOL.md 11.6).
- Nothing to configure on an instance (docs/self-host.md): the routes come with the Worker.
- A malicious app that claims `openlive://` gets codes it cannot exchange; to phish a login it
  must send the person to the consent page, which names the device it is about to trust.
- The app needs the instance's login in the browser each time it adds the instance or its token
  expires; there is no refresh token (a stolen token is revoked, not refreshed).
- When the app is built (A1), it carries `client=openlive-mobile` and registers the `openlive`
  scheme; the invite page's "Open in app" uses `openlive://join?instance=…&invite=…`.
