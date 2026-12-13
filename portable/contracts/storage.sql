-- Optional SQLite host schema, version 1. Enable foreign keys on every connection.
-- Session and analysis JSON remain separate from mutable decisions and app metadata.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS recording (
    id TEXT NOT NULL PRIMARY KEY,
    created_ms INTEGER NOT NULL,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    media_key TEXT UNIQUE,
    duration_ms INTEGER CHECK(duration_ms >= 0),
    status TEXT NOT NULL CHECK(status IN ('capturing','interrupted','pending','analysing','ready','failed')),
    revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0)
);
CREATE INDEX IF NOT EXISTS recent_recordings ON recording(created_ms DESC);
CREATE TABLE IF NOT EXISTS analysis (
    recording_id TEXT NOT NULL REFERENCES recording(id) ON DELETE CASCADE,
    run_id TEXT NOT NULL,
    engine TEXT NOT NULL,
    api INTEGER NOT NULL,
    catalogue_sha256 TEXT,
    has_scores INTEGER NOT NULL CHECK(has_scores IN (0,1)),
    result_json TEXT NOT NULL,
    PRIMARY KEY (recording_id,run_id)
);
CREATE TABLE IF NOT EXISTS decisions (
    recording_id TEXT NOT NULL PRIMARY KEY,
    run_id TEXT NOT NULL,
    edits_json TEXT NOT NULL DEFAULT '[]',
    set_breaks_json TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (recording_id,run_id) REFERENCES analysis(recording_id,run_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS local_names (
    tune_id TEXT NOT NULL PRIMARY KEY,
    title TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS library (
    singleton INTEGER NOT NULL PRIMARY KEY CHECK(singleton=1),
    revision INTEGER NOT NULL CHECK(revision>=0),
    state_json TEXT NOT NULL
);
INSERT OR IGNORE INTO library VALUES (1,0,'{"version":1,"sessions":{},"repertoire":{},"bookmarks":{}}');
PRAGMA user_version=1;
COMMIT;
