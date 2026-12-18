-- 追加黑道分类：站内最终五类（都市、重生、官场、言情、黑道）。
UPDATE books
SET category = '黑道',
    audience = 'male',
    published = 1
WHERE category IN ('黑道', '黑道小说', '黑帮', '黑帮小说', '江湖', '江湖小说');

UPDATE books
SET audience = 'male'
WHERE category IN ('都市', '重生', '官场', '言情', '黑道');

UPDATE books
SET published = 0,
    audience = 'general'
WHERE category NOT IN ('都市', '重生', '官场', '言情', '黑道');
