-- Push notifications to the Android app through the instance's own Firebase project (ADR 0063,
-- docs/PROTOCOL.md 11.8). One row per signed-in app that has notifications on; turning them off
-- there, signing out or revoking the app deletes it, and so does Google saying the token is dead.
CREATE TABLE push_devices (
  id           TEXT PRIMARY KEY,
  app_token_id TEXT NOT NULL UNIQUE REFERENCES app_tokens (id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- The Firebase project the token belongs to: another project's tokens are not sent to.
  project_id   TEXT NOT NULL,
  token        TEXT NOT NULL UNIQUE,
  -- SHA-256 of the key the phone reads its notices with; it opens nothing else.
  key_hash     TEXT NOT NULL UNIQUE,
  mentions     INTEGER NOT NULL,
  streams      INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX push_devices_user_idx ON push_devices (user_id);
