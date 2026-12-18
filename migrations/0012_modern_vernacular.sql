-- 只收现代白话简体小说：存量书在同步时逐本检测古文/文言/半文半白。
-- 未加入书架的古文书删除并记录已删除；已加入书架的保留并记录失败时间，
-- 移出书架保护清零后清空失败时间，之后才可按规则清理。
ALTER TABLE books ADD COLUMN vernacular_checked_at TEXT;
ALTER TABLE books ADD COLUMN vernacular_failed_at TEXT;

CREATE INDEX IF NOT EXISTS idx_books_vernacular_checked
  ON books(vernacular_checked_at, vernacular_failed_at);

UPDATE books
SET quality_source = '中文维基文库现代白话精选',
    quality_label = '现代白话精选'
WHERE source_type = 'wikisource'
  AND (quality_label IS NULL OR quality_label IN ('精选名著', '公共领域成人经典'));
