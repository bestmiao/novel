-- 书架保护只记录书 ID 与保护计数，不记录用户身份、设备或阅读记录。
CREATE TABLE IF NOT EXISTS book_shelf_protection (
  book_id TEXT PRIMARY KEY,
  protect_count INTEGER NOT NULL DEFAULT 0 CHECK (protect_count >= 0),
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_book_shelf_protection_count
  ON book_shelf_protection(protect_count);

-- 繁转简失败的受保护书保留展示，并记录失败时间，避免每次同步都卡在同一本；
-- 移出书架保护清零后会清空此字段，之后才可按原规则清理。
ALTER TABLE books ADD COLUMN simplified_failed_at TEXT;
