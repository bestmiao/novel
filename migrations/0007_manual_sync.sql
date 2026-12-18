CREATE TABLE IF NOT EXISTS manual_sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  running_until INTEGER NOT NULL DEFAULT 0,
  last_manual_started_at INTEGER,
  last_finished_at INTEGER,
  last_status TEXT,
  failed_count INTEGER NOT NULL DEFAULT 0,
  failed_window_started_at INTEGER,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT ''
);
