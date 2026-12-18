-- 去除女生分类：站内只保留男频五类（都市、重生、官场、言情、黑道）。
-- 旧女频主题归入五类；无法归入五类的旧书下架，不再出现在站内。
UPDATE books
SET category = '言情',
    audience = 'male'
WHERE category IN ('古代言情', '现代言情', '青春校园', '甜宠', '虐恋', '情欲类');

UPDATE books
SET category = '重生',
    audience = 'male'
WHERE category IN ('穿越');

UPDATE books
SET category = '都市',
    audience = 'male'
WHERE category IN ('职场', '家庭');

UPDATE books
SET audience = 'male'
WHERE category IN ('都市', '重生', '官场', '言情', '黑道');

UPDATE books
SET published = 0,
    audience = 'general'
WHERE category NOT IN ('都市', '重生', '官场', '言情', '黑道');
