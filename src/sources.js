import { decodeEntities, decodeTextBytes, htmlToText, parseEpub, splitChapters, stripGutenberg } from "./text.js";
import { normalizeAudience, normalizeCategory, resolveCategoryAndAudience } from "./categories.js";

export const DEFAULT_SOURCES = [
  {
    type: "gutenberg",
    name: "Project Gutenberg",
    enabled: true,
    languages: ["zh"],
    topic: "fiction",
    copyright: false,
    limitPerRun: 1,
    maxBookBytes: 8 * 1024 * 1024,
    category: "经典",
  },
  {
    type: "standard-ebooks",
    name: "Standard Ebooks",
    enabled: true,
    feedUrl: "https://standardebooks.org/feeds/atom/new-releases",
    limitPerRun: 1,
    maxBookBytes: 12 * 1024 * 1024,
    category: "经典",
  },
  {
    type: "internet-archive",
    name: "Internet Archive",
    enabled: true,
    query: 'mediatype:texts AND language:chi AND year:[1800 TO 1929] AND (rights:"public domain" OR licenseurl:*publicdomain*)',
    limitPerRun: 1,
    maxBookBytes: 12 * 1024 * 1024,
    category: "经典",
  },
];

const ALLOWED_TYPES = new Set(["gutenberg", "standard-ebooks", "internet-archive", "opds", "rss"]);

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
    category: normalizeCategory(source.category, "经典"),
    audience: normalizeAudience(source.audience, "general"),
  };
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export function sourceKey(source) {
  return `${source.type}:${source.name}:${source.feedUrl || source.query || (source.languages || []).join(",") || "default"}`;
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
  const params = new URLSearchParams({
    copyright: "false",
    mime_type: "text/plain",
    page: String(page),
  });
  if (source.languages?.length) params.set("languages", source.languages.join(","));
  if (source.topic) params.set("topic", source.topic);
  if (source.search) params.set("search", source.search);
  const data = await fetchJson(`https://gutendex.com/books?${params}`, { fetchImpl, maxBytes: 2 * 1024 * 1024 });
  const candidates = (data.results || []).filter((book) => book.copyright === false).map((book) => ({
    sourceType: source.type,
    sourceId: String(book.id),
    sourceName: source.name,
    sourceUrl: `https://www.gutenberg.org/ebooks/${book.id}`,
    license: "Public domain in the USA (Project Gutenberg)",
    title: book.title || `Gutenberg ${book.id}`,
    author: (book.authors || []).map((a) => a.name).filter(Boolean).join("、"),
    category: source.category,
    audience: source.audience,
    subjects: book.subjects || [],
    intro: cleanIntro(book.summaries?.[0] || (book.subjects || []).join("；")),
    coverUrl: pickFormat(book.formats, ["image/jpeg", "image/png"]),
    downloadUrl: pickFormat(book.formats, ["text/plain; charset=utf-8", "text/plain; charset=us-ascii", "text/plain"]),
    format: "txt",
  })).filter((book) => book.downloadUrl);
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
      return { href, rel: xmlAttr(tag, "rel"), type: xmlAttr(tag, "type").toLowerCase(), title: xmlAttr(tag, "title") };
    }).filter((link) => link.href);
    const enclosure = block.match(/<enclosure\b[^>]*>/i)?.[0] || "";
    if (enclosure) {
      let href = xmlAttr(enclosure, "url");
      try { href = new URL(href, baseUrl).toString(); } catch { /* keep raw */ }
      links.push({ href, rel: "enclosure", type: xmlAttr(enclosure, "type").toLowerCase(), title: "" });
    }
    const thumbnailTag = block.match(/<media:thumbnail\b[^>]*>/i)?.[0]
      || block.match(/<link\b[^>]*(?:rel=["'][^"']*(?:thumbnail|image)[^"']*["']|type=["']image\/)[^>]*>/i)?.[0] || "";
    let coverUrl = xmlAttr(thumbnailTag, "url") || xmlAttr(thumbnailTag, "href");
    if (coverUrl) {
      try { coverUrl = new URL(coverUrl, baseUrl).toString(); } catch { /* keep raw */ }
    }
    const authorBlock = block.match(/<author\b[^>]*>([\s\S]*?)<\/author>/i)?.[1] || "";
    return {
      id: xmlBlockText(block, ["id", "guid", "dc:identifier"]),
      title: xmlBlockText(block, ["title"]),
      author: xmlBlockText(authorBlock, ["name"]) || xmlBlockText(block, ["dc:creator", "creator", "author"]),
      intro: cleanIntro(xmlBlockText(block, ["summary", "description", "content", "dc:description"])),
      category: xmlBlockText(block, ["category", "dc:subject"]),
      updated: xmlBlockText(block, ["updated", "pubDate", "dc:date"]),
      links,
      coverUrl,
    };
  }).filter((entry) => entry.title);
}

function chooseFeedDownload(entry, source) {
  const scored = entry.links.map((link) => {
    const url = link.href.toLowerCase();
    let score = -1;
    let format = "";
    if (link.type.includes("epub") || url.includes(".epub")) { score = 50; format = "epub"; }
    else if (link.type.startsWith("text/plain") || url.includes(".txt")) { score = 40; format = "txt"; }
    else if (link.type.startsWith("text/html") || url.includes(".html")) { score = 10; format = "html"; }
    if (/acquisition|open-access|enclosure|download/.test(link.rel)) score += 20;
    if (/sample|preview|thumbnail|image/.test(link.rel)) score -= 100;
    return { ...link, score, format };
  }).filter((link) => link.score >= 0).sort((a, b) => b.score - a.score);
  const chosen = scored[0];
  if (!chosen) return null;
  let downloadUrl = chosen.href;
  try {
    const url = new URL(downloadUrl);
    if (source.type === "standard-ebooks" && url.hostname === "standardebooks.org" && !url.searchParams.has("source")) {
      url.searchParams.set("source", "feed");
      downloadUrl = url.toString();
    }
  } catch { /* ignore */ }
  return { downloadUrl, format: chosen.format };
}

async function listFeed(source, cursor, fetchImpl) {
  const feedUrl = source.feedUrl || (source.type === "standard-ebooks" ? "https://standardebooks.org/feeds/atom/new-releases" : "");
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
      license: source.license || (source.type === "standard-ebooks" ? "Public domain / CC0 (Standard Ebooks)" : "以来源标注为准"),
      title: entry.title,
      author: entry.author,
      category: entry.category || source.category || "其他",
      audience: source.audience,
      subjects: entry.category ? [entry.category] : [],
      intro: entry.intro,
      coverUrl: entry.coverUrl,
      ...download,
    };
  }).filter(Boolean);
  return { candidates, nextCursor: cursor || "1" };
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
    audience: source.audience,
    subjects: Array.isArray(doc.subject) ? doc.subject : [doc.subject].filter(Boolean),
    intro: cleanIntro(doc.description || doc.subject),
    coverUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
    downloadUrl: `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`,
    format: "ia-metadata",
    rights: firstString(doc.rights),
    licenseUrl: firstString(doc.licenseurl),
  }));
  const total = Number(data?.response?.numFound || 0);
  return { candidates, nextCursor: page * 50 < total ? String(page + 1) : "1" };
}

export async function listCandidates(sourceInput, cursor = "1", fetchImpl = fetch) {
  const source = normalizeSource(sourceInput);
  if (source.type === "gutenberg") return listGutenberg(source, cursor, fetchImpl);
  if (source.type === "internet-archive") return listInternetArchive(source, cursor, fetchImpl);
  return listFeed(source, cursor, fetchImpl);
}

function isAllowedIaRights(metadata) {
  const rights = `${firstString(metadata.rights)} ${firstString(metadata.licenseurl)}`.toLowerCase();
  if (!rights.trim()) return false;
  if (/borrow|restricted|inlibrary|copyright/.test(rights) && !/public domain|cc0/.test(rights)) return false;
  return /public domain|publicdomain|cc0|creative commons|creativecommons\.org\/licenses\/by/.test(rights);
}

async function resolveInternetArchive(candidate, source, fetchImpl) {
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
  };
}

export async function downloadCandidate(candidateInput, sourceInput, fetchImpl = fetch) {
  const source = normalizeSource(sourceInput);
  let candidate = { ...candidateInput };
  if (candidate.format === "ia-metadata") candidate = await resolveInternetArchive(candidate, source, fetchImpl);
  const { data, contentType } = await fetchLimited(candidate.downloadUrl, {
    fetchImpl,
    maxBytes: source.maxBookBytes,
    accept: "application/epub+zip, text/plain, text/html;q=0.8, */*;q=0.5",
    timeoutMs: 60000,
  });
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
  const { category, audience } = resolveCategoryAndAudience({
    category: candidate.category || source.category || subjects[0],
    audience: candidate.audience || source.audience,
    subjects,
    intro,
    title,
  });
  return {
    title,
    author: candidate.author || parsed.author || "",
    category,
    audience,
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
  };
}
