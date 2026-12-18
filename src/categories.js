export const AUDIENCES = [
  { value: "all", label: "全部" },
  { value: "male", label: "男频" },
  { value: "female", label: "女频" },
];

export const CATEGORY_GROUPS = {
  male: ["玄幻", "仙侠", "都市", "科幻", "历史", "军事", "游戏", "悬疑", "灵异", "武侠", "奇幻"],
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
const MALE_CATEGORIES = new Set([
  "玄幻", "仙侠", "科幻", "军事", "游戏", "武侠",
]);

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
  "玄幻小说": "玄幻",
  "仙侠小说": "仙侠",
  "修仙": "仙侠",
  "都市小说": "都市",
  "科幻小说": "科幻",
  "历史小说": "历史",
  "军事小说": "军事",
  "游戏小说": "游戏",
  "悬疑推理": "悬疑",
  "推理": "悬疑",
  "灵异小说": "灵异",
  "武侠小说": "武侠",
  "奇幻小说": "奇幻",
  "经典文学": "经典",
}));

const CATEGORY_PATTERNS = [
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
  [/仙侠|修仙|xianxia|cultivation/i, "仙侠"],
  [/玄幻|xuanhuan/i, "玄幻"],
  [/武侠|wuxia|martial arts/i, "武侠"],
  [/科幻|science fiction|sci-fi/i, "科幻"],
  [/军事|战争|military|war fiction/i, "军事"],
  [/游戏|电竞|game fiction|gaming/i, "游戏"],
  [/灵异|鬼怪|horror|ghost stories|supernatural/i, "灵异"],
  [/悬疑|推理|mystery|detective|crime fiction|thriller/i, "悬疑"],
  [/奇幻|fantasy/i, "奇幻"],
  [/历史|historical fiction/i, "历史"],
  [/都市|urban fiction|city fiction/i, "都市"],
  [/经典|classic literature|classics/i, "经典"],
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
  return raw.slice(0, 40);
}

export function inferAudience(categoryValue, hint = "") {
  const category = normalizeCategory(categoryValue, "");
  if (FEMALE_CATEGORIES.has(category)) return "female";
  if (MALE_CATEGORIES.has(category)) return "male";
  const text = String(hint || "");
  if (/言情|爱情|romance|love stories|女主|甜宠|虐恋/i.test(text)) return "female";
  if (/玄幻|仙侠|修仙|武侠|军事|电竞|xuanhuan|xianxia|wuxia/i.test(text)) return "male";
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
  const audience = requested === "general" ? inferred : requested;
  return { category, audience };
}

export function categoriesForAudience(audienceValue) {
  const audience = normalizeAudience(audienceValue, "all");
  if (audience === "male") return [...CATEGORY_GROUPS.male, ...CATEGORY_GROUPS.general];
  if (audience === "female") return [...CATEGORY_GROUPS.female, ...CATEGORY_GROUPS.general];
  return [...ALL_CATEGORIES];
}
