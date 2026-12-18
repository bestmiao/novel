const CHAPTER_RE = /^\s*(?:#{1,3}\s*)?((?:第\s*[0-9零〇一二三四五六七八九十百千万两]+\s*[章节回卷部篇集].{0,80})|(?:chapter\s+[0-9ivxlcdm]+\b.{0,80})|(?:[一二三四五六七八九十]{1,3}|序章|楔子|引子|前言|后记|尾声|番外(?:篇|章)?(?:\s*[0-9一二三四五六七八九十]+)?).{0,80})\s*$/i;

export function decodeEntities(value = "") {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => safeCodePoint(parseInt(n, 10)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…");
}

function safeCodePoint(n) {
  try { return Number.isFinite(n) ? String.fromCodePoint(n) : ""; } catch { return ""; }
}

export function normalizeText(value = "") {
  return String(value)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

export function cleanParagraphs(value = "") {
  return normalizeText(value)
    .split(/\n{2,}/)
    .map((p) => p.split("\n").map((line) => line.trim()).filter(Boolean).join("\n").trim())
    .filter(Boolean)
    .join("\n\n");
}

export function stripGutenberg(value = "") {
  let text = normalizeText(value);
  const start = text.search(/\*\*\*\s*START OF (?:THIS|THE) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (start >= 0) {
    const lineEnd = text.indexOf("\n", start);
    text = text.slice(lineEnd >= 0 ? lineEnd + 1 : start);
  }
  const end = text.search(/\*\*\*\s*END OF (?:THIS|THE) PROJECT GUTENBERG EBOOK/i);
  if (end >= 0) text = text.slice(0, end);
  return cleanParagraphs(text);
}

export function countWords(value = "") {
  const text = String(value);
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ").match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latin;
}

export function splitChapters(input, fallbackTitle = "正文") {
  const text = cleanParagraphs(input);
  if (!text) return [];
  const lines = text.split("\n");
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length > 90) continue;
    const match = line.match(CHAPTER_RE);
    if (match) found.push({ line: i, title: match[1].replace(/\s+/g, " ").trim() });
  }

  // 目录页常连续列出很多章节标题；只保留后面确有正文的标题。
  const usable = found.filter((item, index) => {
    const nextLine = found[index + 1]?.line ?? lines.length;
    const body = lines.slice(item.line + 1, nextLine).join("\n").trim();
    return body.length >= 20 || index === found.length - 1;
  });

  if (usable.length >= 2) {
    const chapters = [];
    const preface = lines.slice(0, usable[0].line).join("\n").trim();
    if (preface.length >= 200) chapters.push({ title: "序章", content: cleanParagraphs(preface) });
    usable.forEach((item, index) => {
      const end = usable[index + 1]?.line ?? lines.length;
      const content = cleanParagraphs(lines.slice(item.line + 1, end).join("\n"));
      if (content) chapters.push({ title: item.title, content });
    });
    if (chapters.length) return chapters;
  }

  if (usable.length === 1) {
    const content = cleanParagraphs(lines.slice(usable[0].line + 1).join("\n"));
    if (content) return [{ title: usable[0].title, content }];
  }

  const paragraphs = text.split(/\n{2,}/);
  const chapters = [];
  let current = [];
  let size = 0;
  for (const paragraph of paragraphs) {
    if (size > 0 && size + paragraph.length > 6500) {
      chapters.push({ title: `第${chapters.length + 1}章`, content: current.join("\n\n") });
      current = [];
      size = 0;
    }
    current.push(paragraph);
    size += paragraph.length;
  }
  if (current.length) chapters.push({ title: chapters.length ? `第${chapters.length + 1}章` : fallbackTitle, content: current.join("\n\n") });
  return chapters;
}

export function htmlToText(html = "") {
  return cleanParagraphs(decodeEntities(String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|h[1-6]|li|blockquote|tr)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")));
}

export function decodeTextBytes(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (view[0] === 0xff && view[1] === 0xfe) return new TextDecoder("utf-16le").decode(view);
  if (view[0] === 0xfe && view[1] === 0xff) return new TextDecoder("utf-16be").decode(view);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(view);
  } catch {
    try { return new TextDecoder("gb18030").decode(view); }
    catch { return new TextDecoder("utf-8").decode(view); }
  }
}

function fnv1a(value) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function makeBookId(sourceType = "local", sourceId = "", title = "", author = "") {
  const cleanSource = String(sourceType || "local").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "local";
  const raw = String(sourceId || `${title}|${author}`);
  const readable = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  return `${cleanSource}-${readable || fnv1a(raw)}-${fnv1a(`${cleanSource}|${raw}`)}`.slice(0, 80);
}

export function packChapters(chapters, bookId, version = "v1") {
  const packs = [];
  let current = [];
  let chars = 0;
  const flush = () => {
    if (!current.length) return;
    const packIndex = packs.length;
    packs.push({
      key: `books/${bookId}/packs/${version}-${String(packIndex).padStart(4, "0")}.json.gz`,
      chapters: current,
      json: JSON.stringify(current.map((chapter) => ({ title: chapter.title, content: chapter.content }))),
    });
    current = [];
    chars = 0;
  };
  chapters.forEach((chapter, idx) => {
    const item = { ...chapter, idx, wordCount: countWords(chapter.content) };
    if (current.length && (current.length >= 50 || chars + item.content.length > 786432)) flush();
    item.packIndex = current.length;
    current.push(item);
    chars += item.content.length;
  });
  flush();
  packs.forEach((pack) => pack.chapters.forEach((chapter) => { chapter.packKey = pack.key; }));
  return packs;
}

export async function gzipText(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function gunzipToText(body) {
  const stream = body.pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

export async function sha256Hex(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function xmlAttr(tag, name) {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match ? decodeEntities(match[2]) : "";
}

function xmlText(xml, names) {
  for (const name of names) {
    const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
    if (match) return htmlToText(match[1]).replace(/\s+/g, " ").trim();
  }
  return "";
}

function resolveZipPath(baseFile, href) {
  const cleanHref = decodeURIComponent(String(href).split("#")[0]);
  const parts = baseFile.split("/").slice(0, -1);
  for (const part of cleanHref.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZipEntries(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("不是有效的 EPUB/ZIP 文件");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("EPUB 目录损坏");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  async function read(name) {
    const entry = entries.get(name);
    if (!entry) return null;
    const localNameLength = view.getUint16(entry.localOffset + 26, true);
    const localExtraLength = view.getUint16(entry.localOffset + 28, true);
    const start = entry.localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(start, start + entry.compressedSize);
    if (entry.method === 0) return new Uint8Array(compressed);
    if (entry.method === 8) return inflateRaw(compressed);
    throw new Error(`EPUB 使用了不支持的压缩方式 ${entry.method}`);
  }
  return { entries, read };
}

export async function parseEpub(input) {
  const zip = await readZipEntries(input);
  const containerBytes = await zip.read("META-INF/container.xml");
  if (!containerBytes) throw new Error("EPUB 缺少 META-INF/container.xml");
  const container = new TextDecoder().decode(containerBytes);
  const rootfileTag = container.match(/<rootfile\b[^>]*>/i)?.[0] || "";
  const opfPath = xmlAttr(rootfileTag, "full-path");
  if (!opfPath) throw new Error("EPUB 缺少 OPF 路径");
  const opfBytes = await zip.read(opfPath);
  if (!opfBytes) throw new Error("EPUB OPF 文件不存在");
  const opf = new TextDecoder().decode(opfBytes);

  const manifest = new Map();
  for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
    const tag = match[0];
    const id = xmlAttr(tag, "id");
    if (!id) continue;
    manifest.set(id, {
      id,
      href: resolveZipPath(opfPath, xmlAttr(tag, "href")),
      mediaType: xmlAttr(tag, "media-type"),
      properties: xmlAttr(tag, "properties"),
    });
  }

  const title = xmlText(opf, ["dc:title", "title"]);
  const author = xmlText(opf, ["dc:creator", "creator"]);
  const intro = xmlText(opf, ["dc:description", "description"]);
  const language = xmlText(opf, ["dc:language", "language"]);
  const subjects = [...opf.matchAll(/<dc:subject(?:\s[^>]*)?>([\s\S]*?)<\/dc:subject>/gi)]
    .map((m) => htmlToText(m[1]).trim()).filter(Boolean);

  let cover = null;
  const coverMeta = opf.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i)?.[0] || "";
  const coverId = xmlAttr(coverMeta, "content");
  const coverItem = [...manifest.values()].find((item) => item.id === coverId || item.properties.split(/\s+/).includes("cover-image"));
  if (coverItem) {
    const data = await zip.read(coverItem.href);
    if (data?.length) cover = { data, type: coverItem.mediaType || "image/jpeg", name: coverItem.href.split("/").pop() };
  }

  const spineIds = [...opf.matchAll(/<itemref\b[^>]*>/gi)].map((m) => xmlAttr(m[0], "idref")).filter(Boolean);
  const chapters = [];
  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item || !/(xhtml|html|xml)/i.test(item.mediaType || item.href)) continue;
    if (/(^|\/)(nav|toc|cover|titlepage|copyright|colophon)(\.|\/|$)/i.test(item.href)) continue;
    const data = await zip.read(item.href);
    if (!data) continue;
    const html = new TextDecoder().decode(data);
    const heading = html.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i)?.[1]
      || html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    let content = htmlToText(html);
    let chapterTitle = htmlToText(heading).replace(/\s+/g, " ").trim();
    if (chapterTitle && content.startsWith(chapterTitle)) content = content.slice(chapterTitle.length).trim();
    if (content.length < 80) continue;
    if (!chapterTitle || /^(contents|table of contents|目录)$/i.test(chapterTitle)) chapterTitle = `第${chapters.length + 1}章`;
    // 一个 XHTML 里包含多章时再按标题拆分。
    const split = splitChapters(`${chapterTitle}\n\n${content}`, chapterTitle);
    if (split.length > 1 && split[0].title === chapterTitle) chapters.push(...split);
    else chapters.push({ title: chapterTitle.slice(0, 120), content });
  }

  if (!chapters.length) throw new Error("EPUB 未识别到正文章节");
  return { title, author, intro, language, subjects, chapters, cover };
}
