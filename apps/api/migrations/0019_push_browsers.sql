-- Web Push to the web app (ADR 0066, docs/PROTOCOL.md 11.10). One row per signed-in browser that has
-- notifications on, tied to its session: signing out or revoking the session ends them, a renewed
-- session takes the row along, and the row goes when the push service says the subscription is gone.
CREATE TABLE push_browsers (
  -- The push service's address for this browser: whoever has it and the keys below can write to it.
  endpoint   TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE REFERENCES sessions (id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  mentions   INTEGER NOT NULL,
  streams    INTEGER NOT NULL,
  -- The language of the words, as the web app showed it last.
  locale     TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX push_browsers_user_idx ON push_browsers (user_id);
