-- 男频“情欲类”显示名改为“言情”；情欲等来源词仍在程序内映射到言情。
UPDATE books
SET category = '言情',
    audience = 'male'
WHERE category = '情欲类';
