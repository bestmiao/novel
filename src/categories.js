export const AUDIENCES = [
  { value: "all", label: "全部" },
  { value: "male", label: "男频" },
  { value: "female", label: "女频" },
];

export const CATEGORY_GROUPS = {
  male: ["都市", "重生", "官场", "言情"],
  female: ["言情", "古代言情", "现代言情", "青春校园", "职场", "家庭", "穿越", "重生", "甜宠", "虐恋", "都市", "历史", "悬疑", "灵异", "奇幻"],
  general: ["经典", "其他"],
};

export const ALL_CATEGORIES = [...new Set([
  ...CATEGORY_GROUPS.male,
  ...CATEGORY_GROUPS.female,
  ...CATEGORY_GROUPS.general,
])];

const FEMALE_CATEGORIES = new Set([
  "言情", "古代言情", "现代言情", "青春校园", "职场", "家庭", "穿越", "重生", "甜宠", "虐恋",
]);
const MALE_CATEGORIES = new Set(CATEGORY_GROUPS.male);
const MALE_ONLY_CATEGORIES = new Set(["官场"]);

const CATEGORY_ALIASES = new Map(Object.entries({
  "言情小说": "言情",
  "爱情": "言情",
  "爱情小说": "言情",
  "古言": "古代言情",
  "古代言情小说": "古代言情",
  "现言": "现代言情",
  "现代言情小说": "现代言情",
  "校园": "青春校园",
  "青春": "青春校园",
  "校园言情": "青春校园",
  "职场言情": "职场",
  "家庭伦理": "家庭",
  "穿越小说": "穿越",
  "重生小说": "重生",
  "甜文": "甜宠",
  "虐文": "虐恋",
  "都市小说": "都市",
  "官场小说": "官场",
  "官场文学": "官场",
  "仕途": "官场",
  "仕途小说": "官场",
  "情欲类": "言情",
  "情欲": "言情",
  "情欲小说": "言情",
  "情色": "言情",
  "情色小说": "言情",
  "艳情": "言情",
  "艳情小说": "言情",
  "成人小说": "言情",
  "历史小说": "历史",
  "悬疑推理": "悬疑",
  "推理": "悬疑",
  "灵异小说": "灵异",
  "奇幻小说": "奇幻",
  "经典文学": "经典",
  // 已删除的男频分类统一落到“其他”，避免旧书源/旧导入把它们带回来。
  "玄幻": "其他",
  "玄幻小说": "其他",
  "仙侠": "其他",
  "仙侠小说": "其他",
  "修仙": "其他",
  "科幻": "其他",
  "科幻小说": "其他",
  "军事": "其他",
  "军事小说": "其他",
  "游戏": "其他",
  "游戏小说": "其他",
  "武侠": "其他",
  "武侠小说": "其他",
}));

const CATEGORY_PATTERNS = [
  [/情欲类|情欲|情色|艳情|成人小说|erotic fiction|erotica/i, "言情"],
  [/官场|仕途|political fiction|bureaucracy fiction/i, "官场"],
  [/古代言情|古言|historical romance/i, "古代言情"],
  [/现代言情|现言|contemporary romance|modern romance/i, "现代言情"],
  [/青春校园|校园|young adult|school stories|coming of age/i, "青春校园"],
  [/甜宠|甜文|sweet romance/i, "甜宠"],
  [/虐恋|虐文|tragic romance/i, "虐恋"],
  [/穿越|time travel|transmigration/i, "穿越"],
  [/重生|rebirth|reincarnation/i, "重生"],
  [/职场|workplace|business fiction|office romance/i, "职场"],
  [/家庭|family saga|domestic fiction/i, "家庭"],
  [/言情|爱情|romance|love stories/i, "言情"],
  [/灵异|鬼怪|horror|ghost stories|supernatural/i, "灵异"],
  [/悬疑|推理|mystery|detective|crime fiction|thriller/i, "悬疑"],
  [/奇幻|fantasy/i, "奇幻"],
  [/历史|historical fiction/i, "历史"],
  [/都市|urban fiction|city fiction/i, "都市"],
  [/经典|classic literature|classics/i, "经典"],
  [/玄幻|仙侠|修仙|武侠|科幻|军事|游戏|电竞|xuanhuan|xianxia|wuxia|science fiction|sci-fi|military fiction|war fiction|game fiction|gaming/i, "其他"],
];

export function normalizeAudience(value, fallback = "general") {
  const text = String(value || "").trim().toLowerCase();
  if (["male", "man", "men", "男频", "男生", "男"].includes(text)) return "male";
  if (["female", "woman", "women", "女频", "女生", "女"].includes(text)) return "female";
  if (["general", "all", "通用", "全部", "不限"].includes(text)) return "general";
  return fallback;
}

export function audienceLabel(value) {
  const audience = normalizeAudience(value);
  if (audience === "male") return "男频";
  if (audience === "female") return "女频";
  return "通用";
}

export function normalizeCategory(value, fallback = "其他") {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (ALL_CATEGORIES.includes(raw)) return raw;
  if (CATEGORY_ALIASES.has(raw)) return CATEGORY_ALIASES.get(raw);
  for (const [pattern, category] of CATEGORY_PATTERNS) {
    if (pattern.test(raw)) return category;
  }
  return fallback;
}

export function inferAudience(categoryValue, hint = "") {
  const category = normalizeCategory(categoryValue, "");
  const text = String(hint || "");
  if (MALE_ONLY_CATEGORIES.has(category)) return "male";
  if (category === "言情") {
    if (/情欲类|情欲|情色|艳情|成人小说|erotic fiction|erotica/i.test(text)) return "male";
    return "female";
  }
  if (category === "重生" || category === "都市") {
    if (/女频|女主|言情|爱情|romance|love stories|甜宠|虐恋/i.test(text)) return "female";
    if (/男频|男主|官场|仕途|情欲|情色/i.test(text)) return "male";
    return category === "重生" ? "female" : "general";
  }
  if (FEMALE_CATEGORIES.has(category)) return "female";
  if (/言情|爱情|romance|love stories|女主|甜宠|虐恋/i.test(text)) return "female";
  if (/官场|仕途|情欲|情色|erotic fiction|erotica/i.test(text)) return "male";
  return "general";
}

export function resolveCategoryAndAudience(input = {}) {
  const hint = [input.category, input.subjects, input.intro, input.title]
    .flat()
    .filter(Boolean)
    .join(" ");
  let category = normalizeCategory(input.category, "");
  if (!category || category === "其他" || category === "经典") {
    const mapped = normalizeCategory(hint, "");
    if (mapped && mapped !== "其他") category = mapped;
  }
  if (!category) category = "其他";
  const inferred = inferAudience(category, hint);
  const requested = normalizeAudience(input.audience, inferred);
  let audience = requested === "general" ? inferred : requested;

  // 男频严格只有都市、重生、官场、言情（情欲等来源词内部映射到言情）。显式标男频但分类不在四类时，
  // 先看主题里能否映射到四类；不能则归通用/其他，不保留已删除男频分类。
  if (audience === "male" && !MALE_CATEGORIES.has(category)) {
    const mapped = normalizeCategory(hint, "");
    if (MALE_CATEGORIES.has(mapped)) {
      category = mapped;
    } else {
      category = "其他";
      audience = "general";
    }
  }
  if (audience === "female" && MALE_ONLY_CATEGORIES.has(category)) {
    category = "其他";
    audience = "general";
  }
  return { category, audience };
}

export function categoriesForAudience(audienceValue) {
  const audience = normalizeAudience(audienceValue, "all");
  if (audience === "male") return [...CATEGORY_GROUPS.male];
  if (audience === "female") return [...CATEGORY_GROUPS.female, ...CATEGORY_GROUPS.general];
  return [...ALL_CATEGORIES];
}
