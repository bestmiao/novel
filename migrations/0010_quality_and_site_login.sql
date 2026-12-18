ALTER TABLE books ADD COLUMN rating REAL;
ALTER TABLE books ADD COLUMN rating_count INTEGER;
ALTER TABLE books ADD COLUMN popularity INTEGER;
ALTER TABLE books ADD COLUMN quality_source TEXT;
ALTER TABLE books ADD COLUMN quality_label TEXT;

CREATE TABLE IF NOT EXISTS site_login_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  failed_count INTEGER NOT NULL DEFAULT 0,
  failed_window_started_at INTEGER,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 现有维基文库书均为人工精选名著，保留并标注；其他旧同步书无可靠评分/热度，先不展示。
UPDATE books
SET quality_source = '中文维基文库精选', quality_label = '精选名著'
WHERE source_type = 'wikisource';

UPDATE books
SET published = 0
WHERE source_type NOT IN ('wikisource', 'demo', 'local')
  AND rating IS NULL AND popularity IS NULL AND quality_label IS NULL;
