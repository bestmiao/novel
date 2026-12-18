import { decodeEntities, decodeTextBytes, htmlToText, parseEpub, splitChapters, stripGutenberg } from "./text.js";
import { normalizeCategory, resolveCategory } from "./categories.js";

export const DEFAULT_SOURCES = [
  {
    type: "wikisource",
    name: "中文维基文库现代白话精选",
    enabled: true,
    language: "zh",
    limitPerRun: 1,
    maxBookBytes: 12 * 1024 * 1024,
    category: "其他",
    works: [
      { title: "駱駝祥子", displayTitle: "骆驼祥子", author: "老舍", category: "都市", intro: "人力车夫祥子在北平城里为一辆自己的车挣扎半生。" },
      { title: "四世同堂", displayTitle: "四世同堂", author: "老舍", category: "都市", intro: "抗战时期北平小羊圈胡同里，祁家四代人的家国与日常。" },
      { title: "阿Q正傳", displayTitle: "阿Q正传", author: "鲁迅", category: "都市", intro: "未庄雇工阿Q的精神胜利法与悲剧命运。" },
      { title: "傷逝 (魯迅)", displayTitle: "伤逝", author: "鲁迅", category: "言情", intro: "涓生与子君从相爱同居到理想破灭的爱情悲剧。" },
      { title: "沉淪 (郁達夫)", displayTitle: "沉沦", author: "郁达夫", category: "言情", intro: "留日青年在孤独、欲望与自尊之间的挣扎。", qualityLabel: "现代白话精选" },
      { title: "春風沉醉的晚上", displayTitle: "春风沉醉的晚上", author: "郁达夫", category: "言情", intro: "失业青年与烟厂女工在上海夜晚的相遇与克制。" },
      { title: "上海的狐步舞(一個斷片)", displayTitle: "上海的狐步舞", author: "穆时英", category: "都市", intro: "霓虹、舞场与欲望交织的上海夜生活切片。" },
      {
        title: "都市風景線", displayTitle: "都市风景线", author: "刘呐鸥", category: "都市",
        intro: "刘呐鸥现代都市短篇集，写上海的游戏、风景与男女关系。",
        pages: ["遊戲 (劉吶鷗)", "風景", "流", "熱情之骨", "兩個時間的不感症者", "禮儀和衛生", "殘留", "方程式"],
      },
      { title: "端午節", displayTitle: "端午节", author: "鲁迅", category: "官场", intro: "兼做官僚的教员方玄绰和他的“差不多”哲学。" },
      { title: "高老夫子", displayTitle: "高老夫子", author: "鲁迅", category: "官场", intro: "高老夫子到女校讲课前后的虚伪与狼狈。" },
      { title: "肥皂", displayTitle: "肥皂", author: "鲁迅", category: "官场", intro: "四铭买肥皂背后的道学面孔与隐秘心思。" },
      { title: "離婚", displayTitle: "离婚", author: "鲁迅", category: "言情", intro: "爱姑为婚姻抗争多年，最终在威势面前低头。" },
      { title: "幸福的家庭", displayTitle: "幸福的家庭", author: "鲁迅", category: "言情", intro: "作家想象中的幸福家庭与现实生活的对照。" },
      { title: "祝福", displayTitle: "祝福", author: "鲁迅", category: "都市", intro: "祥林嫂在鲁镇的遭遇与无声的悲剧。" },
      { title: "孤獨者", displayTitle: "孤独者", author: "鲁迅", category: "都市", intro: "魏连殳从孤高到沉沦的人生转折。" },
      { title: "弟兄", displayTitle: "弟兄", author: "鲁迅", category: "都市", intro: "张沛君兄弟情深背后的现实算计。" },
      { title: "在酒樓上", displayTitle: "在酒楼上", author: "鲁迅", category: "都市", intro: "吕纬甫在酒楼上讲述自己消磨志气的半生。" },
    ],
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 现代中文",
    enabled: true,
    languages: ["zh"],
    search: "鲁迅",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "其他",
  },
  {
    type: "gutenberg",
    name: "Project Gutenberg 老舍",
    enabled: true,
    languages: ["zh"],
    search: "老舍",
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "都市",
  },
  {
    type: "internet-archive",
    name: "Internet Archive 现代中文",
    enabled: true,
    query: 'mediatype:texts AND language:chi AND year:[1919 TO 1975] AND (rights:"public domain" OR licenseurl:*publicdomain* OR licenseurl:*creativecommons*)',
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "其他",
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
    qualitySource: "中文维基文库现代白话精选",
    qualityLabel: work.qualityLabel || "现代白话精选",
    pages: Array.isArray(work.pages) ? work.pages : null,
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

function cleanParsedWikisourceHtml(html) {
  let text = htmlToText(html);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const sisterIndex = lines.findIndex((line) => line.includes("姊妹计划") || line.includes("姊妹計劃"));
  const bodyLines = (sisterIndex >= 0 ? lines.slice(sisterIndex + 1) : lines)
    .filter((line) => line !== "[编辑]" && line !== "[編輯]" && line !== "​");
  const tailIndex = bodyLines.findIndex((line) =>
    /^\d{4}年1月1日，这部作品/.test(line)
    || /^Public domainPublic domain/.test(line)
    || line.includes("本作品现时在两岸因著作权保护期届满")
    || line.includes("本作品現時在兩岸因著作權保護期屆滿"));
  return (tailIndex >= 0 ? bodyLines.slice(0, tailIndex) : bodyLines).join("\n\n");
}

async function fetchParsedWikisourcePage(candidate, source, fetchImpl, title) {
  const language = candidate.language || source.language || "zh";
  const api = `https://${language}.wikisource.org/w/api.php`;
  const params = new URLSearchParams({
    action: "parse",
    format: "json",
    formatversion: "2",
    page: title,
    prop: "text",
  });
  const data = await fetchJson(`${api}?${params}`, {
    fetchImpl,
    maxBytes: source.maxBookBytes,
    timeoutMs: 60000,
  });
  return cleanParsedWikisourceHtml(data.parse?.text || "");
}

async function downloadWikisource(candidate, source, fetchImpl) {
  const language = candidate.language || source.language || "zh";
  const api = `https://${language}.wikisource.org/w/api.php`;
  let pages = Array.isArray(candidate.pages) && candidate.pages.length ? [...candidate.pages] : null;
  if (!pages) {
    const listParams = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      list: "allpages",
      apprefix: `${candidate.workTitle}/`,
      aplimit: "max",
    });
    const listData = await fetchJson(`${api}?${listParams}`, { fetchImpl, maxBytes: 2 * 1024 * 1024, timeoutMs: 30000 });
    pages = (listData.query?.allpages || []).map((page) => page.title).sort(naturalPageCompare);
  }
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
      let cleaned = cleanWikitext(wikitext);
      if (cleaned.text.length < 80 && /<pages\b/i.test(wikitext)) {
        const parsedText = await fetchParsedWikisourcePage(candidate, source, fetchImpl, title);
        cleaned = { title: cleaned.title, text: parsedText };
      }
      if (cleaned.text.length < 80) continue;
      totalChars += cleaned.text.length;
      if (totalChars > 3_500_000) throw new SkipBookError("维基文库全文过大，已跳过以保护 D1 空间");
      const suffix = title.split("/").slice(1).join("/");
      const fallbackTitle = /^\d+$/.test(suffix)
        ? `第${Number(suffix)}章`
        : suffix === "序" || suffix === "序幕"
          ? "序章"
          : (candidate.pages ? title.replace(/\s*\([^)]*\)\s*$/, "") : suffix) || candidate.title;
      chapters.push({
        title: cleaned.title || fallbackTitle,
        content: cleaned.text,
      });
    }
  }
  if (!chapters.length) throw new SkipBookError("维基文库未识别到章节，已跳过");
  const finalChapters = chapters.length === 1 && chapters[0].content.length > 6500
    ? splitChapters(chapters[0].content, chapters[0].title)
    : chapters;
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
    chapters: finalChapters,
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
