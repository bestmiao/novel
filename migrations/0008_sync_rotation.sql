CREATE TABLE IF NOT EXISTS sync_rotation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_index INTEGER NOT NULL DEFAULT 0,
  cycle INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO sync_rotation (id, next_index, cycle, updated_at)
VALUES (1, 0, 1, '');
