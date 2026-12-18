import OpenCC from "opencc-js/t2cn";
import TSCharacters from "opencc-js/dict/TSCharacters";

// 台湾/香港繁体统一转大陆简体。只导入 t2cn 小包，避免完整 OpenCC 词典撑大 Worker。
const convertTw = OpenCC.Converter({ from: "tw", to: "cn" });
const convertHk = OpenCC.Converter({ from: "hk", to: "cn" });

// OpenCC 繁简字表中的繁体字形。转换后仍大量出现，说明文本含无法可靠转换的
// 异体/繁体成分，应跳过而不是把繁体书放进站内。
const TRADITIONAL_CHARS = new Set(
  String(TSCharacters).split("|").map((entry) => entry.split(" ")[0]).filter((char) => [...char].length === 1),
);

export function toSimplified(value) {
  const text = String(value ?? "");
  if (!text) return text;
  // 先处理香港异体，再处理台湾用词/繁体；简体和英文基本不受影响。
  return convertTw(convertHk(text));
}

export function assessSimplified(value) {
  const text = String(value ?? "");
  let chinese = 0;
  let traditional = 0;
  const distinct = new Set();
  for (const char of text) {
    if (/[\u3400-\u9fff\uf900-\ufaff]/.test(char)) chinese++;
    if (TRADITIONAL_CHARS.has(char)) {
      traditional++;
      distinct.add(char);
    }
  }
  const ratio = chinese ? traditional / chinese : 0;
  return {
    chinese,
    traditional,
    distinctTraditional: distinct.size,
    ratio,
    // 允许人名、地名等少量 OpenCC 保留字形；成段残留才判定明显繁体。
    clearlyTraditional: chinese >= 20 && (
      (traditional >= 20 && ratio > 0.005)
      || (distinct.size >= 15 && ratio > 0.002)
      || (chinese < 200 && distinct.size >= 5 && ratio > 0.03)
    ),
  };
}

export function convertBookToSimplified(input) {
  const chapters = (input.chapters || []).map((chapter) => ({
    ...chapter,
    title: toSimplified(chapter.title),
    content: toSimplified(chapter.content),
  }));
  const converted = {
    ...input,
    title: toSimplified(input.title),
    author: toSimplified(input.author),
    intro: toSimplified(input.intro),
    status: toSimplified(input.status),
    sourceName: input.sourceName ? toSimplified(input.sourceName) : input.sourceName,
    license: input.license ? toSimplified(input.license) : input.license,
    chapters,
  };
  const sample = [
    converted.title,
    converted.author,
    converted.intro,
    ...chapters.flatMap((chapter) => [chapter.title, chapter.content]),
  ].join("\n");
  converted.simplifiedAssessment = assessSimplified(sample);
  return converted;
}
