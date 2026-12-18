CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '其他',
  intro TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '连载中',
  cover_key TEXT,
  cover_type TEXT,
  color TEXT NOT NULL DEFAULT '#0f766e',
  word_count INTEGER NOT NULL DEFAULT 0,
  chapter_count INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  source_type TEXT NOT NULL DEFAULT 'local',
  source_id TEXT,
  source_name TEXT,
  source_url TEXT,
  license TEXT,
  content_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_books_source
  ON books(source_type, source_id)
  WHERE source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_books_published_category
  ON books(published, category, views DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_books_title_author
  ON books(title, author);

CREATE TABLE IF NOT EXISTS chapters (
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  title TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  pack_key TEXT NOT NULL,
  pack_index INTEGER NOT NULL,
  PRIMARY KEY (book_id, idx)
);

CREATE INDEX IF NOT EXISTS idx_chapters_pack ON chapters(pack_key);

CREATE TABLE IF NOT EXISTS sync_state (
  source_key TEXT PRIMARY KEY,
  cursor TEXT,
  last_run_at TEXT,
  last_status TEXT,
  last_message TEXT,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_items (
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  book_id TEXT,
  status TEXT NOT NULL,
  message TEXT,
  content_hash TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (source_type, source_id)
);

-- D1-only 正文/封面存储。对象元数据与 32KiB BLOB 分块分开保存，
-- 避免把整包 gzip 或整张封面塞进单行。
CREATE TABLE IF NOT EXISTS content_objects (
  object_key TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pack', 'cover')),
  content_type TEXT,
  byte_length INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_objects_book
  ON content_objects(book_id, kind);

CREATE TABLE IF NOT EXISTS content_chunks (
  object_key TEXT NOT NULL REFERENCES content_objects(object_key) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  byte_length INTEGER NOT NULL,
  PRIMARY KEY (object_key, chunk_index)
);
