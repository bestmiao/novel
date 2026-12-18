-- 男频严格只保留：都市、重生、官场、情欲类。
UPDATE books
SET audience = 'male'
WHERE category IN ('官场', '情欲类');

UPDATE books
SET audience = 'general',
    category = CASE
      WHEN category IN ('玄幻', '仙侠', '科幻', '军事', '游戏', '武侠') THEN '其他'
      ELSE category
    END
WHERE audience = 'male'
  AND category NOT IN ('都市', '重生', '官场', '情欲类');

UPDATE books
SET category = '其他',
    audience = CASE WHEN audience = 'male' THEN 'general' ELSE audience END
WHERE category IN ('玄幻', '仙侠', '科幻', '军事', '游戏', '武侠');
