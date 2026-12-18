import { decodeEntities, decodeTextBytes, htmlToText, parseEpub, splitChapters, stripGutenberg } from "./text.js";
import { normalizeCategory, resolveCategory } from "./categories.js";

export const DEFAULT_SOURCES = [
  {
    type: "wikisource",
    name: "中文维基文库",
    enabled: true,
    language: "zh",
    limitPerRun: 1,
    maxBookBytes: 12 * 1024 * 1024,
    category: "其他",
    works: [
      { title: "官場現形記", displayTitle: "官场现形记", author: "李宝嘉", category: "官场", intro: "晚清谴责小说，写官场钻营、捐官与吏治腐败。" },
      { title: "二十年目睹之怪現狀", displayTitle: "二十年目睹之怪现状", author: "吴趼人", category: "官场", intro: "以亲历见闻写晚清官场、商场与世态。" },
      { title: "海上花列傳", displayTitle: "海上花列传", author: "韩邦庆", category: "都市", intro: "写晚清上海租界妓院与都市人情。" },
      { title: "老殘遊記", displayTitle: "老残游记", author: "刘鹗", category: "都市", intro: "游医老残行走江湖，见官场与民间疾苦。" },
      { title: "紅樓夢", displayTitle: "红楼梦", author: "曹雪芹", category: "言情", intro: "贾宝玉与林黛玉、薛宝钗的爱情悲剧及贾府兴衰。" },
      { title: "金瓶梅", displayTitle: "金瓶梅", author: "兰陵笑笑生", category: "言情", intro: "西门庆与潘金莲等人的欲望、家庭与世情故事。", qualityLabel: "公共领域成人经典" },
      { title: "肉蒲團", displayTitle: "肉蒲团", author: "李渔", category: "言情", intro: "明末清初世情小说，以未央生经历写欲望与因果。", qualityLabel: "公共领域成人经典" },
      { title: "弁而釵", displayTitle: "弁而钗", author: "醉西湖心月主人", category: "言情", intro: "明代世情小说集，写情与欲的纠葛。", qualityLabel: "公共领域成人经典" },
      { title: "宜春香質", displayTitle: "宜春香质", author: "醉西湖心月主人", category: "言情", intro: "明代世情小说，以风月、雪月、花月、月月四集写人情欲望。", qualityLabel: "公共领域成人经典" },
      { title: "燈草和尚", displayTitle: "灯草和尚", author: "佚名", category: "言情", intro: "清代世情小说，写杨官儿与灯草和尚的奇遇。", qualityLabel: "公共领域成人经典" },
      { title: "姑妄言", displayTitle: "姑妄言", author: "曹去晶", category: "言情", intro: "清代世情小说，写瞿友、钟情等人的情场与世态。", qualityLabel: "公共领域成人经典" },
      { title: "隔簾花影", displayTitle: "隔帘花影", author: "佚名", category: "言情", intro: "清代世情小说，续写金瓶梅人物后事与欲望因果。", qualityLabel: "公共领域成人经典" },
      { title: "續金瓶梅", displayTitle: "续金瓶梅", author: "丁耀亢", category: "言情", intro: "清初续作，写西门庆等人转世后的因果报应。", qualityLabel: "公共领域成人经典" },
      { title: "三俠五義", displayTitle: "三侠五义", author: "石玉昆", category: "黑道", intro: "包拯断案与南侠展昭等江湖侠客故事。" },
      { title: "小五義", displayTitle: "小五义", author: "石玉昆", category: "黑道", intro: "续写五义后人行走江湖、惩奸除恶。" },
      { title: "儒林外史", displayTitle: "儒林外史", author: "吴敬梓", category: "官场", intro: "讽刺科举、功名与士林世态。" },
      { title: "文明小史", displayTitle: "文明小史", author: "李宝嘉", category: "都市", intro: "晚清新旧冲突下的官场与都市世态。" },
      { title: "孽海花", displayTitle: "孽海花", author: "曾朴", category: "官场", intro: "以金雯青与傅彩云写晚清政局和情场。" },
      { title: "品花寶鑒", displayTitle: "品花宝鉴", author: "陈森", category: "言情", intro: "清代都市梨园与才子佳人故事。" },
      { title: "花月痕", displayTitle: "花月痕", author: "魏秀仁", category: "言情", intro: "韩荷生与杜采秋的爱情悲剧。" },
      { title: "恨海", displayTitle: "恨海", author: "吴趼人", category: "言情", intro: "庚子之乱中的婚约、离散与情海波澜。" },
    ],
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 中文",
    enabled: true,
    languages: ["zh"],
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "其他",
  },
  {
    type: "internet-archive",
    name: "Internet Archive 中文",
    enabled: true,
    query: 'mediatype:texts AND language:chi AND year:[1800 TO 1929] AND (rights:"public domain" OR licenseurl:*publicdomain*)',
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "其他",
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 言情",
    enabled: true,
    languages: ["en"],
    topic: "romance",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "言情",
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 官场",
    enabled: true,
    languages: ["en"],
    topic: "political fiction",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "官场",
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 黑道",
    enabled: true,
    languages: ["en"],
    topic: "mafia",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "黑道",
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 重生",
    enabled: true,
    languages: ["en"],
    topic: "reincarnation",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "重生",
  },
  {
    type: "standard-ebooks",
    name: "Standard Ebooks",
    enabled: true,
    feedUrl: "https://standardebooks.org/feeds/atom/new-releases",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "其他",
  },
  {
    type: "unglue",
    name: "Unglue.it 言情",
    enabled: true,
    feedUrl: "https://unglue.it/api/opds/all/kw.Romance/?order_by=popular",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "言情",
  },
  {
    type: "unglue",
    name: "Unglue.it 官场",
    enabled: true,
    feedUrl: "https://unglue.it/api/opds/all/kw.Political%20fiction/?order_by=popular",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "官场",
  },
  {
    type: "open-library",
    name: "Open Library 都市",
    enabled: true,
    query: "urban fiction",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "都市",
  },
  {
    type: "open-library",
    name: "Open Library 黑道",
    enabled: true,
    query: "mafia fiction",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "黑道",
  },
  {
    type: "open-library",
    name: "Open Library 重生",
    enabled: true,
    query: "reincarnation fiction",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "重生",
  },
  {
    type: "internet-archive",
    name: "Internet Archive 言情",
    enabled: true,
    query: 'mediatype:texts AND language:eng AND subject:(romance OR "love stories") AND year:[1800 TO 1929] AND (rights:"public domain" OR licenseurl:*publicdomain*)',
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "言情",
  },
];

const ALLOWED_TYPES = new Set(["gutenberg", "standard-ebooks", "internet-archive", "wikisource", "unglue", "open-library", "opds", "rss"]);

export class SkipBookError extends Error {}

export function parseSourcesConfig(value) {
  if (!value) return structuredClone(DEFAULT_SOURCES);
  let parsed;
  try { parsed = typeof value === "string" ? JSON.parse(value) : value; }
  catch { throw new Error("BOOK_SOURCES_JSON 不是有效 JSON"); }
  const list = Array.isArray(parsed) ? parsed : parsed?.sources;
  if (!Array.isArray(list)) throw new Error("BOOK_SOURCES_JSON 必须是数组或 {sources:[...]}");
  return list.map((source, index) => normalizeSource(source, index));
}

export function normalizeSource(source, index = 0) {
  if (!source || typeof source !== "object") throw new Error(`书源配置第 ${index + 1} 项无效`);
  const type = String(source.type || "").trim().toLowerCase();
  if (!ALLOWED_TYPES.has(type)) throw new Error(`不支持的书源类型：${type || "(空)"}；只允许公开/授权来源`);
  return {
    ...source,
    type,
    name: String(source.name || type),
    enabled: source.enabled !== false,
    limitPerRun: clampInt(source.limitPerRun, 1, 10, 1),
    maxBookBytes: clampInt(source.maxBookBytes, 1024 * 1024, 64 * 1024 * 1024, 12 * 1024 * 1024),
    category: normalizeCategory(source.category, "其他"),
    maxExaminedPerRun: clampInt(source.maxExaminedPerRun, 1, 12, 8),
  };
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export function sourceKey(source) {
  return `${source.type}:${source.name}:${source.feedUrl || source.query || source.topic || (source.languages || []).join(",") || "default"}`;
}

export async function fetchLimited(url, { maxBytes = 12 * 1024 * 1024, fetchImpl = fetch, accept = "*/*", timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: {
        accept,
        "user-agent": "NovelReader/1.0 (+public-domain book sync)",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`下载失败 HTTP ${response.status}：${url}`);
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > maxBytes) throw new SkipBookError(`文件过大 ${(declared / 1048576).toFixed(1)}MB，已跳过`);
    if (!response.body) {
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length > maxBytes) throw new SkipBookError("文件过大，已跳过");
      return { data, contentType: response.headers.get("content-type") || "", finalUrl: response.url || url };
    }
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new SkipBookError(`文件超过 ${(maxBytes / 1048576).toFixed(0)}MB 上限，已跳过`);
      }
      chunks.push(value);
    }
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
    return { data, contentType: response.headers.get("content-type") || "", finalUrl: response.url || url };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options) {
  const { data } = await fetchLimited(url, { ...options, accept: "application/json" });
  return JSON.parse(new TextDecoder().decode(data));
}

async function fetchText(url, options) {
  const { data } = await fetchLimited(url, options);
  return decodeTextBytes(data);
}

function firstString(value) {
  if (Array.isArray(value)) return value.map(firstString).filter(Boolean).join("、");
  return value == null ? "" : String(value).trim();
}

function cleanIntro(value) {
  return htmlToText(firstString(value)).replace(/\s+/g, " ").trim().slice(0, 1200);
}

function pickFormat(formats, prefixes) {
  const entries = Object.entries(formats || {});
  for (const prefix of prefixes) {
    const found = entries.find(([type]) => type.toLowerCase().startsWith(prefix));
    if (found) return found[1];
  }
  return "";
}

async function listGutenberg(source, cursor, fetchImpl) {
  const page = clampInt(cursor, 1, 10000, 1);
  const params = new URLSearchParams({ page: String(page), sort: "popular" });
  if (source.languages?.length) params.set("languages", source.languages.join(","));
  if (source.topic) params.set("topic", source.topic);
  if (source.search) params.set("search", source.search);
  const data = await fetchJson(`https://gutendex.com/books/?${params}`, {
    fetchImpl,
    maxBytes: 4 * 1024 * 1024,
    timeoutMs: 30000,
  });
  const candidates = (data.results || []).filter((book) => book.copyright === false && book.media_type === "Text")
    .map((book) => {
      const formats = book.formats || {};
      const downloadUrl = formats["text/plain; charset=utf-8"] || formats["application/epub+zip"] || formats["text/plain"] || "";
      if (!downloadUrl) return null;
      return {
        sourceType: source.type,
        sourceId: String(book.id),
        sourceName: source.name,
        sourceUrl: `https://www.gutenberg.org/ebooks/${book.id}`,
        license: "Public domain in the USA (Project Gutenberg)",
        title: book.title,
        author: (book.authors || []).map((author) => author.name).join("、"),
        category: source.category,
        subjects: [...(book.subjects || []), ...(book.bookshelves || [])],
        intro: cleanIntro((book.summaries || [])[0] || ""),
        coverUrl: formats["image/jpeg"] || "",
        downloadUrl,
        format: downloadUrl.includes(".epub") ? "epub" : "txt",
        popularity: Number(book.download_count || 0) || null,
        qualitySource: "Project Gutenberg下载量",
      };
    }).filter(Boolean);
  return { candidates, nextCursor: data.next ? String(page + 1) : "1" };
}

function xmlAttr(tag, name) {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match ? decodeEntities(match[2]) : "";
}

function xmlBlockText(block, names) {
  for (const name of names) {
    const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
    if (match) return htmlToText(match[1]).replace(/\s+/g, " ").trim();
  }
  return "";
}

export function parseFeedEntries(xml, baseUrl) {
  const blocks = [
    ...String(xml).matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi),
    ...String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
  ].map((m) => m[1]);
  return blocks.map((block) => {
    const links = [...block.matchAll(/<link\b[^>]*>/gi)].map((m) => {
      const tag = m[0];
      let href = xmlAttr(tag, "href");
      if (!href) href = htmlToText(tag.replace(/<link\b[^>]*>/i, ""));
      try { href = new URL(href, baseUrl).toString(); } catch { /* keep raw */ }
      return { href, rel: xmlAttr(tag, "rel"), type: xmlAttr(tag, "type").toLowerCase(), title: xmlAttr(tag, "title"), rights: xmlAttr(tag, "dcterms:rights") || xmlAttr(tag, "rights") };
    }).filter((link) => link.href);
    const enclosure = block.match(/<enclosure\b[^>]*>/i)?.[0] || "";
    if (enclosure) {
      let href = xmlAttr(enclosure, "url");
      try { href = new URL(href, baseUrl).toString(); } catch { /* keep raw */ }
      links.push({ href, rel: "enclosure", type: xmlAttr(enclosure, "type").toLowerCase(), title: "", rights: xmlAttr(enclosure, "dcterms:rights") || xmlAttr(enclosure, "rights") });
    }
    const thumbnailTag = block.match(/<media:thumbnail\b[^>]*>/i)?.[0]
      || block.match(/<link\b[^>]*(?:rel=["'][^"']*(?:thumbnail|image)[^"']*["']|type=["']image\/)[^>]*>/i)?.[0] || "";
    let coverUrl = xmlAttr(thumbnailTag, "url") || xmlAttr(thumbnailTag, "href");
    if (coverUrl) {
      try { coverUrl = new URL(coverUrl, baseUrl).toString(); } catch { /* keep raw */ }
    }
    const authorBlock = block.match(/<author\b[^>]*>([\s\S]*?)<\/author>/i)?.[1] || "";
    const categories = [
      ...[...block.matchAll(/<category\b[^>]*>/gi)].map((m) => xmlAttr(m[0], "term") || xmlAttr(m[0], "label")),
      xmlBlockText(block, ["dc:subject", "dcterms:subject"]),
    ].filter(Boolean);
    return {
      id: xmlBlockText(block, ["id", "guid", "dc:identifier"]),
      title: xmlBlockText(block, ["title"]),
      author: xmlBlockText(authorBlock, ["name"]) || xmlBlockText(block, ["dc:creator", "creator", "author"]),
      intro: cleanIntro(xmlBlockText(block, ["summary", "description", "content", "dc:description"])),
      category: categories[0] || "",
      categories,
      rights: xmlBlockText(block, ["rights", "dcterms:rights", "dc:rights"]),
      language: xmlBlockText(block, ["dcterms:language", "dc:language", "language"]),
      rating: Number(
        block.match(/<opds:rating\b[^>]*(?:average|value)\s*=\s*["']([0-9.]+)["']/i)?.[1]
        || xmlBlockText(block, ["schema:ratingValue", "ratingValue", "rating"]) || 0,
      ) || null,
      ratingCount: Number(
        block.match(/<opds:rating\b[^>]*(?:count|numberOfRatings)\s*=\s*["']([0-9]+)["']/i)?.[1]
        || xmlBlockText(block, ["schema:reviewCount", "reviewCount", "ratingCount"]) || 0,
      ) || null,
      popularity: Number(xmlBlockText(block, ["downloads", "downloadCount", "popularity"]) || 0) || null,
      updated: xmlBlockText(block, ["updated", "pubDate", "dc:date"]),
      links,
      coverUrl,
    };
  }).filter((entry) => entry.title);
}

function isOpenRights(value) {
  const rights = String(value || "").trim().toLowerCase();
  if (!rights || rights === "none") return false;
  return /public domain|publicdomain|pd-us|cc0|creative commons|cc by|cc-by|licenses\/by|by-sa|by-nc|gfdl|gnu free documentation/.test(rights);
}

function chooseFeedDownload(entry, source) {
  const scored = entry.links.map((link) => {
    const url = link.href.toLowerCase();
    const rel = String(link.rel || "").toLowerCase();
    let score = -1;
    let format = "";
    if (/sample|preview|thumbnail|image|borrow|buy/.test(rel)) return { ...link, score: -100, format };
    if (link.type.includes("epub") || url.includes(".epub")) { score = 50; format = "epub"; }
    else if (link.type.startsWith("text/plain") || url.includes(".txt")) { score = 40; format = "txt"; }
    else if (link.type.startsWith("text/html") || url.includes(".html")) { score = 10; format = "html"; }
    if (/open-access/.test(rel)) score += 40;
    else if (/acquisition|enclosure|download/.test(rel)) score += 20;
    if (isOpenRights(link.rights)) score += 10;
    return { ...link, score, format };
  }).filter((link) => link.score >= 0).sort((a, b) => b.score - a.score);
  const chosen = scored[0];
  if (!chosen) return null;
  // Unglue.it 等目录必须明确标注 PD/CC；未知授权不导入。
  if (source.type === "unglue" && !isOpenRights(chosen.rights || entry.rights)) return null;
  let downloadUrl = chosen.href;
  try {
    const url = new URL(downloadUrl);
    if ((source.type === "standard-ebooks" || url.hostname === "standardebooks.org") && !url.searchParams.has("source")) {
      url.searchParams.set("source", "feed");
      downloadUrl = url.toString();
    }
  } catch { /* ignore */ }
  return { downloadUrl, format: chosen.format, rights: chosen.rights || entry.rights || "" };
}

async function listFeed(source, cursor, fetchImpl) {
  let feedUrl = source.feedUrl || (source.type === "standard-ebooks" ? "https://standardebooks.org/feeds/atom/new-releases" : "");
  const page = clampInt(cursor, 0, 10000, 0);
  if (source.type === "unglue" && feedUrl) {
    const url = new URL(feedUrl);
    url.searchParams.set("page", String(page));
    feedUrl = url.toString();
  }
  if (!feedUrl) throw new Error(`${source.name} 缺少 feedUrl`);
  const xml = await fetchText(feedUrl, { fetchImpl, maxBytes: 4 * 1024 * 1024, accept: "application/atom+xml, application/rss+xml, application/xml, text/xml" });
  const candidates = parseFeedEntries(xml, feedUrl).map((entry) => {
    const download = chooseFeedDownload(entry, source);
    if (!download) return null;
    const sourceId = entry.id || download.downloadUrl;
    return {
      sourceType: source.type,
      sourceId,
      sourceName: source.name,
      sourceUrl: entry.links.find((link) => /alternate|text\/html/.test(`${link.rel} ${link.type}`))?.href || feedUrl,
      license: download.rights || entry.rights || source.license || (source.type === "standard-ebooks" ? "Public domain / CC0 (Standard Ebooks)" : "以来源标注为准"),
      title: entry.title,
      author: entry.author,
      category: entry.category || source.category || "其他",
      subjects: entry.categories?.length ? entry.categories : (entry.category ? [entry.category] : []),
      intro: entry.intro,
      coverUrl: entry.coverUrl,
      rating: entry.rating,
      ratingCount: entry.ratingCount,
      popularity: entry.popularity,
      qualitySource: entry.rating ? `${source.name}评分` : (entry.popularity ? `${source.name}热度` : null),
      ...download,
    };
  }).filter(Boolean);
  const hasNext = /<link\b[^>]*rel=["']next["']/i.test(xml);
  return { candidates, nextCursor: source.type === "unglue" ? String(hasNext ? page + 1 : 0) : (cursor || "1") };
}

async function listInternetArchive(source, cursor, fetchImpl) {
  const page = clampInt(cursor, 1, 10000, 1);
  const query = `${source.query || "mediatype:texts"} AND mediatype:texts AND -access-restricted-item:true`;
  const params = new URLSearchParams({ q: query, rows: "50", page: String(page), output: "json" });
  for (const field of ["identifier", "title", "creator", "description", "subject", "language", "year", "rights", "licenseurl", "downloads"]) {
    params.append("fl[]", field);
  }
  params.append("sort[]", "downloads desc");
  const data = await fetchJson(`https://archive.org/advancedsearch.php?${params}`, { fetchImpl, maxBytes: 4 * 1024 * 1024 });
  const docs = data?.response?.docs || [];
  const candidates = docs.map((doc) => ({
    sourceType: source.type,
    sourceId: String(doc.identifier),
    sourceName: source.name,
    sourceUrl: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
    license: firstString(doc.rights || doc.licenseurl),
    title: firstString(doc.title) || String(doc.identifier),
    author: firstString(doc.creator),
    category: source.category,
    subjects: Array.isArray(doc.subject) ? doc.subject : [doc.subject].filter(Boolean),
    intro: cleanIntro(doc.description || doc.subject),
    coverUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
    downloadUrl: `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`,
    format: "ia-metadata",
    rights: firstString(doc.rights),
    licenseUrl: firstString(doc.licenseurl),
    popularity: Number(doc.downloads || 0) || null,
    qualitySource: "Internet Archive下载量",
  }));
  const total = Number(data?.response?.numFound || 0);
  return { candidates, nextCursor: page * 50 < total ? String(page + 1) : "1" };
}


function listWikisource(source, cursor) {
  const works = Array.isArray(source.works) ? source.works : [];
  if (!works.length) throw new Error(`${source.name} 缺少 works 书目`);
  const start = clampInt(cursor, 0, works.length - 1, 0);
  const ordered = [...works.slice(start), ...works.slice(0, start)];
  const language = String(source.language || "zh").replace(/[^a-z-]/gi, "") || "zh";
  const candidates = ordered.map((work) => ({
    sourceType: source.type,
    sourceId: `${language}:${work.title}`,
    sourceName: source.name,
    sourceUrl: `https://${language}.wikisource.org/wiki/${encodeURIComponent(work.title)}`,
    license: "Public domain / CC BY-SA (Wikisource)",
    title: work.displayTitle || work.title,
    author: work.author || "",
    category: work.category || source.category,
    subjects: [work.category || source.category].filter(Boolean),
    intro: work.intro || "",
    coverUrl: "",
    downloadUrl: `https://${language}.wikisource.org/w/api.php`,
    format: "wikisource",
    workTitle: work.title,
    language,
    curatedClassic: true,
    qualitySource: "中文维基文库精选",
    qualityLabel: work.qualityLabel || "精选名著",
  }));
  return { candidates, nextCursor: String((start + 1) % works.length) };
}

async function listOpenLibrary(source, cursor, fetchImpl) {
  const page = clampInt(cursor, 1, 10000, 1);
  const params = new URLSearchParams({
    query: source.query || "fiction",
    mode: "open_access",
    limit: "25",
    page: String(page),
  });
  const data = await fetchJson(`https://openlibrary.org/opds/search?${params}`, {
    fetchImpl,
    maxBytes: 4 * 1024 * 1024,
    timeoutMs: 30000,
  });
  const candidates = [];
  for (const publication of data.publications || []) {
    const metadata = publication.metadata || {};
    const editions = (publication.links || []).map((link) => ({
      link,
      edition: link.properties?.edition || {},
      offer: link.properties?.edition?.offer || {},
      authenticate: Boolean(link.properties?.authenticate),
    })).filter((item) => /open-access/i.test(item.offer.rel || ""));
    if (!editions.length) continue;
    // Internet Archive 版本可再核对 rights；Standard Ebooks 本身为公共领域/CC0。
    editions.sort((a, b) => {
      const rank = (item) => item.edition.distributor === "Internet Archive" ? 0 : item.edition.distributor === "Standard Ebooks" ? 1 : 2;
      return rank(a) - rank(b);
    });
    const chosen = editions[0];
    const iaId = chosen.link.href.match(/[?&]identifier=([^&]+)/)?.[1];
    const author = (metadata.author || []).map((item) => typeof item === "string" ? item : item.name).filter(Boolean).join("、");
    const subjects = (metadata.subject || []).map((item) => typeof item === "string" ? item : item.name).filter(Boolean);
    const coverUrl = (publication.images || []).find((image) => /cover/i.test(image.rel || ""))?.href || chosen.edition.cover?.href || "";
    if (iaId) {
      const identifier = decodeURIComponent(iaId);
      candidates.push({
        sourceType: "internet-archive",
        sourceId: identifier,
        sourceName: source.name,
        sourceUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
        license: "",
        title: metadata.title || identifier,
        author,
        category: source.category,
        subjects,
        intro: cleanIntro(metadata.description),
        coverUrl,
        downloadUrl: `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
        format: "ia-metadata",
      });
    } else {
      candidates.push({
        sourceType: source.type,
        sourceId: chosen.edition.key || chosen.link.href,
        sourceName: source.name,
        sourceUrl: (publication.links || []).find((link) => link.type === "text/html")?.href || chosen.link.href,
        license: chosen.edition.distributor === "Standard Ebooks"
          ? "Public domain / CC0 (Standard Ebooks via Open Library)"
          : "Open access (Open Library)",
        title: metadata.title || chosen.edition.key || "未命名",
        author,
        category: source.category,
        subjects,
        intro: cleanIntro(metadata.description),
        coverUrl,
        downloadUrl: chosen.link.href,
        format: "open-library-publication",
      });
    }
  }
  const total = Number(data.metadata?.numberOfItems || 0);
  return { candidates, nextCursor: page * 25 < total ? String(page + 1) : "1" };
}

export async function listCandidates(sourceInput, cursor = "1", fetchImpl = fetch) {
  const source = normalizeSource(sourceInput);
  if (source.type === "gutenberg") return listGutenberg(source, cursor, fetchImpl);
  if (source.type === "internet-archive") return listInternetArchive(source, cursor, fetchImpl);
  if (source.type === "wikisource") return listWikisource(source, cursor);
  if (source.type === "open-library") return listOpenLibrary(source, cursor, fetchImpl);
  return listFeed(source, cursor, fetchImpl);
}

function isAllowedIaRights(metadata) {
  const rights = `${firstString(metadata.rights)} ${firstString(metadata.licenseurl)}`.toLowerCase();
  if (!rights.trim()) return false;
  if (/borrow|restricted|inlibrary|copyright/.test(rights) && !/public domain|cc0/.test(rights)) return false;
  return /public domain|publicdomain|cc0|creative commons|creativecommons\.org\/licenses\/by/.test(rights);
}

async function resolveInternetArchive(candidate, source, fetchImpl) {
  let popularity = candidate.popularity || null;
  if (!popularity) {
    const params = new URLSearchParams({
      q: `identifier:(${candidate.sourceId})`, rows: "1", output: "json",
    });
    params.append("fl[]", "identifier");
    params.append("fl[]", "downloads");
    const search = await fetchJson(`https://archive.org/advancedsearch.php?${params}`, {
      fetchImpl, maxBytes: 1024 * 1024,
    }).catch(() => null);
    popularity = Number(search?.response?.docs?.[0]?.downloads || 0) || null;
  }
  const data = await fetchJson(candidate.downloadUrl, { fetchImpl, maxBytes: 4 * 1024 * 1024 });
  const metadata = data.metadata || {};
  if (String(metadata["access-restricted-item"]).toLowerCase() === "true") throw new SkipBookError("Internet Archive 受限借阅条目，已跳过");
  if (!isAllowedIaRights(metadata)) throw new SkipBookError("Internet Archive 条目未明确标注公共领域/CC 授权，已跳过");
  const files = Array.isArray(data.files) ? data.files : [];
  const usable = files.map((file) => {
    const name = String(file.name || "");
    const lower = name.toLowerCase();
    let score = -1;
    let format = "";
    if (lower.endsWith("_djvu.txt")) { score = 50; format = "txt"; }
    else if (lower.endsWith(".txt")) { score = 40; format = "txt"; }
    else if (lower.endsWith(".epub")) { score = 30; format = "epub"; }
    const size = Number(file.size || 0);
    if (size > source.maxBookBytes) score -= 100;
    return { ...file, score, format, size };
  }).filter((file) => file.score >= 0).sort((a, b) => b.score - a.score || a.size - b.size);
  const file = usable[0];
  if (!file) throw new SkipBookError("Internet Archive 条目没有可导入的 TXT/EPUB");
  return {
    ...candidate,
    title: firstString(metadata.title) || candidate.title,
    author: firstString(metadata.creator) || candidate.author,
    intro: cleanIntro(metadata.description) || candidate.intro,
    subjects: [
      ...(candidate.subjects || []),
      ...(Array.isArray(metadata.subject) ? metadata.subject : [metadata.subject].filter(Boolean)),
    ],
    license: firstString(metadata.rights || metadata.licenseurl) || candidate.license,
    downloadUrl: `https://archive.org/download/${encodeURIComponent(candidate.sourceId)}/${encodeURIComponent(file.name)}`,
    format: file.format,
    popularity,
    qualitySource: "Internet Archive下载量",
  };
}


async function resolveGutenberg(candidate, source, fetchImpl) {
  const xml = await fetchText(candidate.downloadUrl, {
    fetchImpl,
    maxBytes: 2 * 1024 * 1024,
    accept: "application/atom+xml;profile=opds-catalog, application/xml, text/xml",
    timeoutMs: 30000,
  });
  const entries = parseFeedEntries(xml, candidate.downloadUrl);
  const entry = entries.find((item) => chooseFeedDownload(item, source)) || entries[0];
  if (!entry) throw new SkipBookError("Project Gutenberg 条目为空，已跳过");
  if (!/public domain/i.test(entry.rights || "")) {
    throw new SkipBookError("Project Gutenberg 条目未明确标注 Public domain，已跳过");
  }
  const download = chooseFeedDownload(entry, source);
  if (!download) throw new SkipBookError("Project Gutenberg 条目没有可导入全文，已跳过");
  return {
    ...candidate,
    title: entry.title || candidate.title,
    author: entry.author || candidate.author,
    intro: cleanIntro(entry.intro.replace(/^.*?Summary:\s*/i, "")) || candidate.intro,
    subjects: [...(candidate.subjects || []), ...(entry.categories || [])],
    license: entry.rights,
    coverUrl: entry.coverUrl || candidate.coverUrl,
    downloadUrl: download.downloadUrl,
    format: download.format,
  };
}

async function resolveOpenLibrary(candidate, source, fetchImpl) {
  const data = await fetchJson(candidate.downloadUrl, {
    fetchImpl,
    maxBytes: 2 * 1024 * 1024,
    timeoutMs: 30000,
  });
  const links = (data.links || []).filter((link) =>
    /open-access/i.test(String(link.rel || "")) && !link.properties?.authenticate);
  const chosen = links.find((link) => /epub/i.test(`${link.type} ${link.href}`))
    || links.find((link) => /text\/plain|\.txt/i.test(`${link.type} ${link.href}`));
  if (!chosen) throw new SkipBookError("Open Library 条目没有开放获取全文，已跳过");
  let downloadUrl = chosen.href;
  try {
    const url = new URL(downloadUrl);
    if (url.hostname === "standardebooks.org" && !url.searchParams.has("source")) {
      url.searchParams.set("source", "feed");
      downloadUrl = url.toString();
    }
  } catch { /* ignore */ }
  const metadata = data.metadata || {};
  return {
    ...candidate,
    title: metadata.title || candidate.title,
    intro: cleanIntro(metadata.description) || candidate.intro,
    subjects: [
      ...(candidate.subjects || []),
      ...(metadata.subject || []).map((item) => typeof item === "string" ? item : item.name).filter(Boolean),
    ],
    coverUrl: (data.images || []).find((image) => /cover/i.test(image.rel || ""))?.href || candidate.coverUrl,
    downloadUrl,
    format: /epub/i.test(`${chosen.type} ${chosen.href}`) ? "epub" : "txt",
  };
}

export function cleanWikitext(value) {
  let text = String(value || "");
  const novelTitle = text.match(/\{\{Novel\|[^|]*\|([^|}]+)/i)?.[1]?.trim() || "";
  text = text.replace(/<onlyinclude>|<\/onlyinclude>/gi, "");
  text = text.replace(/\{\{\*\|([\s\S]*?)\}\}/g, "〈$1〉");
  text = text.replace(/\{\{gap\}\}/gi, "　　");
  // 模板可能嵌套，循环删除；正文中的普通花括号很少。
  for (let i = 0; i < 8 && /\{\{[\s\S]*?\}\}/.test(text); i++) {
    text = text.replace(/\{\{(?:[^{}]|\{[^{}]*\})*\}\}/g, "");
  }
  text = text
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/^=+\s*(.*?)\s*=+$/gm, "$1")
    .replace(/__TOC__|__NOTOC__/g, "")
    .replace(/^\[\[(?:Category|分類|分类):.*$/gim, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: novelTitle, text };
}

function naturalPageCompare(a, b) {
  return a.localeCompare(b, "zh-Hans-CN", { numeric: true, sensitivity: "base" });
}

async function downloadWikisource(candidate, source, fetchImpl) {
  const language = candidate.language || source.language || "zh";
  const api = `https://${language}.wikisource.org/w/api.php`;
  const listParams = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    list: "allpages",
    apprefix: `${candidate.workTitle}/`,
    aplimit: "max",
  });
  const listData = await fetchJson(`${api}?${listParams}`, { fetchImpl, maxBytes: 2 * 1024 * 1024, timeoutMs: 30000 });
  let pages = (listData.query?.allpages || []).map((page) => page.title).sort(naturalPageCompare);
  // 序/前言保留，正文页优先；避免把版本说明等子页当章节。
  pages = pages.filter((title) => !/\/(?:版本|说明|說明|校对|校對|目录|目錄)$/.test(title));
  if (!pages.length) pages = [candidate.workTitle];
  if (pages.length > 180) throw new SkipBookError(`维基文库章节过多（${pages.length}），已跳过以保护同步额度`);

  const chapters = [];
  let totalChars = 0;
  for (let i = 0; i < pages.length; i += 25) {
    const batch = pages.slice(i, i + 25);
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      titles: batch.join("|"),
    });
    const data = await fetchJson(`${api}?${params}`, {
      fetchImpl,
      maxBytes: source.maxBookBytes,
      timeoutMs: 60000,
    });
    const byTitle = new Map((data.query?.pages || []).map((page) => [page.title, page]));
    for (const title of batch) {
      const page = byTitle.get(title);
      const wikitext = page?.revisions?.[0]?.slots?.main?.content || "";
      const cleaned = cleanWikitext(wikitext);
      if (cleaned.text.length < 80) continue;
      totalChars += cleaned.text.length;
      if (totalChars > 3_500_000) throw new SkipBookError("维基文库全文过大，已跳过以保护 D1 空间");
      chapters.push({
        title: cleaned.title || title.split("/").slice(1).join("/") || candidate.title,
        content: cleaned.text,
      });
    }
  }
  if (!chapters.length) throw new SkipBookError("维基文库未识别到章节，已跳过");
  return {
    title: candidate.title,
    author: candidate.author,
    category: candidate.category,
    intro: candidate.intro,
    status: "已完结",
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    sourceName: candidate.sourceName,
    sourceUrl: candidate.sourceUrl,
    license: candidate.license,
    coverUrl: "",
    cover: null,
    chapters,
    curatedClassic: candidate.curatedClassic,
    qualitySource: candidate.qualitySource,
    qualityLabel: candidate.qualityLabel,
  };
}

export async function downloadCandidate(candidateInput, sourceInput, fetchImpl = fetch) {
  const source = normalizeSource(sourceInput);
  let candidate = { ...candidateInput };
  if (candidate.format === "wikisource") return downloadWikisource(candidate, source, fetchImpl);
  if (candidate.format === "ia-metadata") candidate = await resolveInternetArchive(candidate, source, fetchImpl);
  if (candidate.format === "gutenberg-opds") candidate = await resolveGutenberg(candidate, source, fetchImpl);
  if (candidate.format === "open-library-publication") candidate = await resolveOpenLibrary(candidate, source, fetchImpl);
  let { data, contentType, finalUrl } = await fetchLimited(candidate.downloadUrl, {
    fetchImpl,
    maxBytes: source.maxBookBytes,
    accept: "application/epub+zip, text/plain, text/html;q=0.8, */*;q=0.5",
    timeoutMs: 60000,
  });
  if (candidate.format === "epub" && !(data[0] === 0x50 && data[1] === 0x4b)) {
    const html = decodeTextBytes(data);
    const refresh = html.match(/<meta\b[^>]*http-equiv=["']refresh["'][^>]*content=["'][^"']*url=([^"']+)["']/i)?.[1]
      || html.match(/<meta\b[^>]*content=["'][^"']*url=([^"']+)["'][^>]*http-equiv=["']refresh["']/i)?.[1];
    if (refresh) {
      const nextUrl = new URL(decodeEntities(refresh), finalUrl || candidate.downloadUrl).toString();
      ({ data, contentType, finalUrl } = await fetchLimited(nextUrl, {
        fetchImpl,
        maxBytes: source.maxBookBytes,
        accept: "application/epub+zip, */*;q=0.5",
        timeoutMs: 60000,
      }));
    }
  }
  const isEpub = candidate.format === "epub" || contentType.includes("epub") || (data[0] === 0x50 && data[1] === 0x4b);
  let parsed;
  if (isEpub) {
    parsed = await parseEpub(data);
  } else {
    let text = decodeTextBytes(data);
    if (candidate.sourceType === "gutenberg") text = stripGutenberg(text);
    else if (candidate.format === "html" || contentType.includes("html")) text = htmlToText(text);
    parsed = { chapters: splitChapters(text, candidate.title) };
  }
  if (!parsed.chapters?.length) throw new SkipBookError("未识别到章节，已跳过");
  const title = candidate.title || parsed.title || "未命名";
  const intro = candidate.intro || parsed.intro || "";
  const subjects = [...(candidate.subjects || []), ...(parsed.subjects || [])];
  const category = resolveCategory({
    category: candidate.category || source.category || subjects[0],
    subjects,
    intro,
    title,
  });
  if (category === "其他") throw new SkipBookError("不属于都市、重生、官场、言情、黑道五类，已跳过");
  return {
    title,
    author: candidate.author || parsed.author || "",
    category,
    intro,
    status: "已完结",
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    sourceName: candidate.sourceName,
    sourceUrl: candidate.sourceUrl,
    license: candidate.license || source.license || "",
    coverUrl: candidate.coverUrl || "",
    cover: parsed.cover || null,
    chapters: parsed.chapters,
    rating: candidate.rating,
    ratingCount: candidate.ratingCount,
    popularity: candidate.popularity,
    qualitySource: candidate.qualitySource,
    qualityLabel: candidate.qualityLabel,
    curatedClassic: candidate.curatedClassic,
  };
}
