// 现代白话检测：只收现代白话简体小说，古文、文言、半文半白明显的小说不导入。
// 指标用真实文本校准：
// - 现代白话（鲁迅/老舍/郁达夫/穆时英）：现代标记约 190-280/千汉字，“的”约 46-70/千汉字，古文标记 <6/千汉字。
// - 晚清半文半白（官场现形记/二十年目睹之怪现状/老残游记/孽海花/恨海）：现代标记约 129-189/千汉字，“的”约 16-32/千汉字。
// - 古典小说（红楼梦/儒林外史/三侠五义）：现代标记约 74-148/千汉字，“的”约 5-15/千汉字。
// 当代对话体小说的“的”可能偏低，但人称/语气/现代虚词密度很高，因此用组合门槛而不是单看“的”。
// 当代正式叙述（如官场小说）现代标记可低至约 147/千汉字，但古文标记接近 0（<3.5）、“之”<1；
// 晚清半文半白即使现代标记高，古文标记也明显更高（官场现形记约 14、二十年目睹之怪现状约 6.8 且“之”约 5.3）。

const MODERN_MARKERS = [
  "的", "了", "是", "在", "和", "把", "被", "让", "给", "对", "从", "到",
  "也", "都", "还", "又", "很", "没有", "我们", "你们", "他们", "她们", "自己",
  "时候", "现在", "已经", "因为", "所以", "但是", "如果", "虽然", "而且", "或者",
  "什么", "怎么", "这样", "那样", "一个", "这个", "那个", "知道", "觉得",
  "看见", "听见", "起来", "出来", "下去", "这", "那", "呢", "吗", "吧",
  "啊", "呀", "啦", "我", "你", "他", "她", "它", "们",
];

const CLASSICAL_MARKERS = [
  "之乎者也", "于是乎", "之谓", "是故", "是以", "然则", "若夫", "且夫",
  "奈何", "何以", "何故", "何为", "安得", "岂", "焉", "矣", "哉", "耶",
  "欤", "乎", "乃", "遂", "盖", "惟", "唯", "耳", "曰", "云", "谓",
  "吾", "汝", "尔", "予", "朕", "妾", "奴家", "小的", "老爷", "太太",
  "相公", "娘子", "官人", "小人", "卑职", "下官", "本官", "大人", "禀",
  "且说", "却说", "话说", "只见", "但见", "不在话下", "欲知后事",
  "下回分解", "有诗为证", "正是", "原来", "不提",
];

const PREFACE_TITLE_RE = /^(序|序言|前言|楔子|引子|目录|版本|说明|校对|凡例)/;

function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while (true) {
    index = text.indexOf(needle, index);
    if (index < 0) break;
    count++;
    index += needle.length;
  }
  return count;
}

function sampleBookText(input, maxChars = 90000) {
  const chapters = Array.isArray(input?.chapters) ? input.chapters : null;
  if (!chapters) return String(input ?? "").slice(0, maxChars);
  const usable = chapters.filter((chapter) => chapter?.content?.trim());
  const body = usable.filter((chapter) => !PREFACE_TITLE_RE.test(String(chapter.title || "").trim()));
  const totalChars = usable.reduce((sum, chapter) => sum + String(chapter.content || "").length, 0);
  const bodyChars = body.reduce((sum, chapter) => sum + String(chapter.content || "").length, 0);
  const pool = body.length && bodyChars >= totalChars * 0.5 ? body : usable;
  if (!pool.length) return "";
  // 分布采样：开头、中段、结尾都取，避免只看序言或第一章误判。
  const picks = [];
  const wanted = Math.min(pool.length, 12);
  for (let i = 0; i < wanted; i++) {
    const index = wanted === 1 ? 0 : Math.round((i * (pool.length - 1)) / (wanted - 1));
    if (!picks.includes(index)) picks.push(index);
  }
  const perChapter = Math.max(2000, Math.floor(maxChars / picks.length));
  return picks.map((index) => {
    const content = String(pool[index].content || "");
    if (content.length <= perChapter) return content;
    const head = content.slice(0, Math.floor(perChapter * 0.6));
    const tail = content.slice(-Math.floor(perChapter * 0.4));
    return `${head}\n${tail}`;
  }).join("\n");
}

export function assessModernVernacular(input, options = {}) {
  const text = sampleBookText(input, options.maxChars || 90000);
  const chinese = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const letters = chinese + latin;
  const chineseRatio = letters ? chinese / letters : 0;
  const perThousand = (count) => (chinese ? (count / chinese) * 1000 : 0);
  const modernCount = MODERN_MARKERS.reduce((sum, marker) => sum + countOccurrences(text, marker), 0);
  const classicalCount = CLASSICAL_MARKERS.reduce((sum, marker) => sum + countOccurrences(text, marker), 0);
  const dePerThousand = perThousand(countOccurrences(text, "的"));
  const zhiPerThousand = perThousand(countOccurrences(text, "之"));
  const yuePerThousand = perThousand(countOccurrences(text, "曰"));
  const modernPerThousand = perThousand(modernCount);
  const classicalPerThousand = perThousand(classicalCount);

  const metrics = {
    chinese,
    chineseRatio,
    dePerThousand,
    zhiPerThousand,
    yuePerThousand,
    modernPerThousand,
    classicalPerThousand,
  };

  const minChinese = options.minChinese ?? 300;
  if (chinese < minChinese || chineseRatio < 0.65) {
    return {
      ok: false,
      clearlyClassical: false,
      reason: "不是现代白话简体中文小说，已跳过",
      metrics,
    };
  }

  const modernDensityOk = modernPerThousand >= 200
    || (dePerThousand >= 45 && modernPerThousand >= 180)
    || (dePerThousand >= 38 && modernPerThousand >= 190)
    // 当代正式叙述：现代标记偏低，但几乎没有古文标记和“之”。
    || (modernPerThousand >= 140 && dePerThousand >= 15
      && classicalPerThousand <= 3.5 && zhiPerThousand <= 1.5);
  const classicalDensityOk = classicalPerThousand <= 7.5
    && yuePerThousand <= 0.5
    && !(zhiPerThousand > 4.5 && dePerThousand < 35);

  const ok = modernDensityOk && classicalDensityOk;
  return {
    ok,
    clearlyClassical: !ok,
    reason: ok ? "现代白话" : "古文/文言/半文半白明显，只收现代白话简体小说，已跳过",
    metrics,
  };
}

export function isModernVernacular(input, options = {}) {
  return assessModernVernacular(input, options).ok;
}
