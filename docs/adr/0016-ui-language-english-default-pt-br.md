# 0016. UI in English by default, pt-BR optional; the server returns codes

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 16; §19.1

## Context

The group speaks Portuguese, but the code and product are in English (ADR 0015).

## Decision

The interface ships in `en` (default and fallback for any missing key) and `pt-BR`, with room for
more languages without code changes. Language order: saved profile preference (`users.locale`),
then the browser language, then `en`. Dates, numbers and units use `Intl`. **The server never
returns user-facing text**: the API and the `RoomDO` return error and event codes with parameters
(`{ "code": "viewer_limit_reached", "limit": 6 }`) and the web translates them, so the backend stays
in English and translation lives in one place. Magic-link e-mails and Discord webhook messages use
the user's or space's locale; the helper follows the system or profile language.

## Consequences

- The i18n library (react-i18next or Lingui) is chosen in Phase 1.
- CI checks that every key exists in both languages and lints hard-coded visible strings.
- `docs/PROTOCOL.md` defines the codes and their parameters.
