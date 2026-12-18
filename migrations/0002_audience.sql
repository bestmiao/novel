ALTER TABLE books ADD COLUMN audience TEXT NOT NULL DEFAULT 'general';

UPDATE books
SET audience = 'female'
WHERE category IN ('言情', '古代言情', '现代言情', '青春校园', '职场', '家庭', '穿越', '重生', '甜宠', '虐恋');

UPDATE books
SET audience = 'male'
WHERE category IN ('玄幻', '仙侠', '科幻', '军事', '游戏', '武侠');

CREATE INDEX IF NOT EXISTS idx_books_published_audience_category
  ON books(published, audience, category, views DESC, updated_at DESC);
