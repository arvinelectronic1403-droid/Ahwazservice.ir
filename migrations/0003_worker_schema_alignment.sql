-- Upgrade databases initialized with the original schema.sql.
-- Run only against databases that still use key/value settings and image services.

ALTER TABLE settings RENAME TO settings_legacy_0003;
CREATE TABLE settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL
);
INSERT INTO settings(setting_key, setting_value)
SELECT key, value FROM settings_legacy_0003;

ALTER TABLE services ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
UPDATE services SET image_url = image WHERE image_url = '';

CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_started_at INTEGER NOT NULL,
    attempt_count INTEGER NOT NULL
);
INSERT OR IGNORE INTO admin_sessions(token_hash, expires_at)
SELECT token_hash, expires_at FROM sessions;

CREATE TABLE IF NOT EXISTS pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT ''
);
