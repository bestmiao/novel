export const CATEGORIES = ["都市", "重生", "官场", "言情", "黑道"];
export const ALL_CATEGORIES = [...CATEGORIES];

const CATEGORY_SET = new Set(CATEGORIES);

// 站内只保留男频五类。旧女频/通用主题只作为来源识别词，
// 归入五类之一；无法归入五类的主题返回“其他”，不会发布到站内。
const CATEGORY_ALIASES = new Map(Object.entries({
  "都市小说": "都市",
  "职场": "都市",
  "职场言情": "都市",
  "家庭": "都市",
  "家庭伦理": "都市",
  "重生小说": "重生",
  "穿越": "重生",
  "穿越小说": "重生",
  "官场小说": "官场",
  "官场文学": "官场",
  "仕途": "官场",
  "仕途小说": "官场",
  "言情小说": "言情",
  "爱情": "言情",
  "爱情小说": "言情",
  "古代言情": "言情",
  "古代言情小说": "言情",
  "古言": "言情",
  "现代言情": "言情",
  "现代言情小说": "言情",
  "现言": "言情",
  "青春校园": "言情",
  "校园": "言情",
  "青春": "言情",
  "校园言情": "言情",
  "甜宠": "言情",
  "甜文": "言情",
  "虐恋": "言情",
  "虐文": "言情",
  "情欲类": "言情",
  "情欲": "言情",
  "情欲小说": "言情",
  "情色": "言情",
  "情色小说": "言情",
  "艳情": "言情",
  "艳情小说": "言情",
  "成人小说": "言情",
  "黑道小说": "黑道",
  "黑帮": "黑道",
  "黑帮小说": "黑道",
  "江湖": "黑道",
  "江湖小说": "黑道",
}));

const CATEGORY_PATTERNS = [
  [/黑道|黑帮|江湖|mafia|gangster|organized crime|crime syndicate|underworld/i, "黑道"],
  [/情欲类|情欲|情色|艳情|成人小说|erotic fiction|erotica/i, "言情"],
  [/官场|仕途|political fiction|bureaucracy fiction/i, "官场"],
  [/重生|穿越|rebirth|reincarnation|transmigration|time travel/i, "重生"],
  [/言情|爱情|古言|现言|甜宠|甜文|虐恋|虐文|青春校园|校园言情|romance|love stories|historical romance|contemporary romance|modern romance|sweet romance|tragic romance|office romance/i, "言情"],
  [/都市|职场|家庭|urban fiction|city fiction|workplace|business fiction|family saga|domestic fiction/i, "都市"],
];

export function normalizeCategory(value, fallback = "其他") {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (CATEGORY_SET.has(raw)) return raw;
  if (CATEGORY_ALIASES.has(raw)) return CATEGORY_ALIASES.get(raw);
  for (const [pattern, category] of CATEGORY_PATTERNS) {
    if (pattern.test(raw)) return category;
  }
  return fallback;
}

export function resolveCategory(input = {}) {
  const hint = [input.category, input.subjects, input.intro, input.title]
    .flat()
    .filter(Boolean)
    .join(" ");
  let category = normalizeCategory(input.category, "");
  if (!category || category === "其他") {
    const mapped = normalizeCategory(hint, "");
    if (CATEGORY_SET.has(mapped)) category = mapped;
  }
  return CATEGORY_SET.has(category) ? category : "其他";
}

export function isSiteCategory(value) {
  return CATEGORY_SET.has(value);
}
