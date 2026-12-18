import { countWords, gunzipToText, gzipText, makeBookId, packChapters, sha256Hex } from "./text.js";
import { downloadCandidate, fetchLimited, listCandidates, normalizeSource, parseSourcesConfig, SkipBookError, sourceKey } from "./sources.js";
import { deleteContentObjects, MAX_COVER_BYTES, putContentObject, readContentObject } from "./storage.js";
import { convertBookToSimplified } from "./simplified.js";
import { assessQuality, normalizeQuality, qualityLabel } from "./quality.js";
import { resolveCategory } from "./categories.js";
import { isShelfProtected } from "./shelf-protection.js";
import { assessModernVernacular } from "./vernacular.js";
import ORIGINAL_BOOKS from "./original-books.json" with { type: "json" };

const COLORS = ["#0f766e", "#7c3f21", "#274c77", "#9a3412", "#365314", "#6d28d9", "#9f1239", "#155e75"];

// Workers Free: 50 external subrequests/invocation, and every redirect hop counts.
// Keep a hard, conservative fetch-call budget (counting each call as up to two
// subrequests) and rotate through sources instead of touching all of them.
export const SYNC_SOURCES_PER_RUN = 3;
export const SYNC_FETCH_CALL_BUDGET = 18;
export const SYNC_ESTIMATED_SUBREQUESTS_PER_FETCH = 2;
const SYNC_DOWNLOAD_ATTEMPTS_PER_SOURCE = 2;
const SYNC_DOWNLOAD_ATTEMPTS_PER_RUN = 6;

class SyncBudgetError extends Error {}

function colorFor(value) {
  let hash = 0;
  for (const ch of String(value)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

function extForType(type = "", name = "") {
  if (/png/i.test(type) || /\.png$/i.test(name)) return "png";
  if (/webp/i.test(type) || /\.webp$/i.test(name)) return "webp";
  if (/gif/i.test(type) || /\.gif$/i.test(name)) return "gif";
  return "jpg";
}

async function first(env, sql, ...params) {
  return env.DB.prepare(sql).bind(...params).first();
}

async function all(env, sql, ...params) {
  const result = await env.DB.prepare(sql).bind(...params).all();
  return result.results || result || [];
}

async function run(env, sql, ...params) {
  return env.DB.prepare(sql).bind(...params).run();
}

async function findExistingBook(env, input) {
  const title = String(input.title || "未命名").trim();
  const author = String(input.author || "").trim();
  const sourceType = String(input.sourceType || "local");
  const sourceId = input.sourceId ? String(input.sourceId) : null;
  const existingRows = await all(env, `SELECT books.*,
      COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count
    FROM books
    WHERE (source_id IS NOT NULL AND source_type=? AND source_id=?)
       OR id=?
       OR (lower(title)=lower(?) AND lower(author)=lower(?))
    LIMIT 10`, sourceType, sourceId || "", input.id || "", title, author);
  return existingRows.find((row) => sourceId && row.source_type === sourceType && row.source_id === sourceId)
    || existingRows.find((row) => input.id && row.id === input.id)
    || existingRows[0]
    || null;
}

export async function importBook(env, inputInput, options = {}) {
  if (!env.DB) throw new Error("缺少 DB 绑定");
  const input = options.convertSimplified === false ? inputInput : convertBookToSimplified(inputInput);
  if (input.simplifiedAssessment?.clearlyTraditional) {
    const protectedExisting = await findExistingBook(env, input).catch(() => null);
    if (protectedExisting && await isShelfProtected(env, protectedExisting.id)) {
      return { status: "skipped", reason: "shelf-protected-traditional", bookId: protectedExisting.id };
    }
    throw new SkipBookError("繁体转换后仍明显残留繁体，已跳过");
  }
  const chapters = (input.chapters || []).filter((chapter) => chapter?.content?.trim());
  if (!chapters.length) throw new SkipBookError("没有可导入章节");
  const vernacularAssessment = assessModernVernacular({ ...input, chapters });
  input.vernacularAssessment = vernacularAssessment;
  if (options.requireModernVernacular && !vernacularAssessment.ok) {
    const protectedExisting = await findExistingBook(env, input).catch(() => null);
    if (protectedExisting && await isShelfProtected(env, protectedExisting.id)) {
      return { status: "skipped", reason: "shelf-protected-classical", bookId: protectedExisting.id, vernacularAssessment };
    }
    throw new SkipBookError(vernacularAssessment.reason);
  }
  const title = String(input.title || "未命名").trim();
  const author = String(input.author || "").trim();
  const sourceType = String(input.sourceType || "local");
  const sourceId = input.sourceId ? String(input.sourceId) : null;
  const imageFingerprint = chapters.map((c) => c.image?.data ? `${c.image.type || ""}:${c.image.data.length}:${String(c.image.data).slice(0, 64)}` : "").join("|");
  const contentHash = await sha256Hex(`${chapters.map((c) => `${c.title}\n${c.content}`).join("\n\u0000\n")}\n${imageFingerprint}`);

  const existing = await findExistingBook(env, input);
  const shelfProtected = Number(existing?.shelf_protect_count || 0) > 0;
  if (existing && sourceId && existing.source_id && existing.source_id !== sourceId
      && !(existing.source_type === sourceType && existing.source_id === sourceId)
      && existing.id !== input.id) {
    return { status: "skipped", reason: "duplicate-title-author", bookId: existing.id, contentHash };
  }
  if (existing?.content_hash === contentHash && !options.force) {
    if (shelfProtected && existing.published === 0) {
      await run(env, "UPDATE books SET published=1 WHERE id=?", existing.id).catch(() => {});
    }
    return { status: "skipped", reason: "unchanged", bookId: existing.id, contentHash };
  }

  const bookId = existing?.id || input.id || makeBookId(sourceType, sourceId || "", title, author);
  const version = contentHash.slice(0, 12);
  const packs = packChapters(chapters, bookId, version);
  const oldObjects = existing
    ? await all(env, "SELECT DISTINCT pack_key AS key FROM chapters WHERE book_id=? UNION SELECT image_key AS key FROM chapters WHERE book_id=? AND image_key IS NOT NULL", bookId, bookId).catch(async () => all(env, "SELECT DISTINCT pack_key AS key FROM chapters WHERE book_id=?", bookId))
    : [];
  if (existing?.cover_key) oldObjects.push({ key: existing.cover_key });

  for (const pack of packs) {
    const compressed = await gzipText(pack.json);
    await putContentObject(env, {
      key: pack.key,
      bookId,
      kind: "pack",
      contentType: "application/json+gzip",
      data: compressed,
    });
    pack.compressedBytes = compressed.length;
    pack.rawBytes = new TextEncoder().encode(pack.json).length;
  }

  let coverKey = existing?.cover_key || null;
  let coverType = existing?.cover_type || null;
  let coverData = input.cover?.data || null;
  let coverMime = input.cover?.type || "";
  let coverName = input.cover?.name || "";
  if (!coverData && input.coverUrl && !options.skipCoverFetch) {
    try {
      const fetched = await fetchLimited(input.coverUrl, {
        fetchImpl: options.fetchImpl || fetch,
        maxBytes: MAX_COVER_BYTES,
        accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5",
        timeoutMs: 20000,
      });
      if (/^image\//i.test(fetched.contentType) || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(input.coverUrl)) {
        coverData = fetched.data;
        coverMime = fetched.contentType || "image/jpeg";
        coverName = input.coverUrl;
      }
    } catch {
      // 封面失败不影响正文导入，读者端会生成文字封面。
    }
  }
  if (coverData?.length && coverData.length <= MAX_COVER_BYTES) {
    coverType = coverMime || "image/jpeg";
    coverKey = `books/${bookId}/cover-${version}.${extForType(coverType, coverName)}`;
    await putContentObject(env, {
      key: coverKey,
      bookId,
      kind: "cover",
      contentType: coverType,
      data: coverData,
    });
  }

  const chapterImages = new Map();
  for (let idx = 0; idx < chapters.length; idx++) {
    const image = chapters[idx].image;
    let data = image?.data || null;
    if (typeof data === "string") {
      try { data = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)); } catch { data = null; }
    }
    if (data?.length && data.length <= MAX_COVER_BYTES) {
      const type = image.type || "image/jpeg";
      const key = `books/${bookId}/chapter-${idx + 1}-${version}.${extForType(type, image.name || "")}`;
      await putContentObject(env, { key, bookId, kind: "cover", contentType: type, data });
      chapterImages.set(idx, { key, type });
    }
  }

  const now = new Date().toISOString();
  const wordCount = chapters.reduce((sum, chapter) => sum + countWords(chapter.content), 0);
  const published = shelfProtected ? 1 : (input.published === false ? 0 : 1);
  let category = resolveCategory(input);
  if (category === "其他") {
    if (!shelfProtected) throw new SkipBookError("分类只能是都市、重生、官场、言情、黑道");
    category = existing.category;
  }
  const audience = "male";
  const statements = [
    env.DB.prepare(`INSERT INTO books (
      id,title,author,category,audience,intro,status,cover_key,cover_type,color,word_count,chapter_count,views,published,
      source_type,source_id,source_name,source_url,license,content_hash,created_at,updated_at,simplified_at,simplified_failed_at,rating,rating_count,popularity,quality_source,quality_label,vernacular_checked_at,vernacular_failed_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      title=excluded.title, author=excluded.author, category=excluded.category, audience=excluded.audience, intro=excluded.intro,
      status=excluded.status, cover_key=excluded.cover_key, cover_type=excluded.cover_type, color=excluded.color,
      word_count=excluded.word_count, chapter_count=excluded.chapter_count, published=excluded.published,
      source_type=excluded.source_type, source_id=excluded.source_id, source_name=excluded.source_name,
      source_url=excluded.source_url, license=excluded.license, content_hash=excluded.content_hash,
      updated_at=excluded.updated_at, simplified_at=excluded.simplified_at, simplified_failed_at=excluded.simplified_failed_at,
      rating=excluded.rating, rating_count=excluded.rating_count, popularity=excluded.popularity,
      quality_source=excluded.quality_source, quality_label=excluded.quality_label,
      vernacular_checked_at=excluded.vernacular_checked_at, vernacular_failed_at=excluded.vernacular_failed_at`).bind(
      bookId,
      title,
      author,
      category,
      audience,
      String(input.intro || "").slice(0, 3000),
      String(input.status || "连载中"),
      coverKey,
      coverType,
      input.color || existing?.color || colorFor(`${title}|${author}`),
      wordCount,
      chapters.length,
      existing?.views || 0,
      published,
      sourceType,
      sourceId,
      input.sourceName || null,
      input.sourceUrl || null,
      input.license || null,
      contentHash,
      existing?.created_at || now,
      now,
      options.convertSimplified === false ? null : now,
      null,
      normalizeQuality(input).rating,
      normalizeQuality(input).ratingCount,
      normalizeQuality(input).popularity,
      normalizeQuality(input).qualitySource,
      qualityLabel(input) || null,
      vernacularAssessment.ok ? now : (existing?.vernacular_checked_at || null),
      vernacularAssessment.ok ? null : (existing?.vernacular_failed_at || null),
    ),
    env.DB.prepare("DELETE FROM chapters WHERE book_id=?").bind(bookId),
  ];
  for (const pack of packs) {
    for (const chapter of pack.chapters) {
      statements.push(env.DB.prepare(
        "INSERT INTO chapters (book_id,idx,title,word_count,pack_key,pack_index,image_key,image_type) VALUES (?,?,?,?,?,?,?,?)",
      ).bind(bookId, chapter.idx, chapter.title, chapter.wordCount, chapter.packKey, chapter.packIndex, chapterImages.get(chapter.idx)?.key || null, chapterImages.get(chapter.idx)?.type || null));
    }
  }
  for (let i = 0; i < statements.length; i += 100) {
    await env.DB.batch(statements.slice(i, i + 100));
  }

  const keep = new Set([...packs.map((pack) => pack.key), coverKey, ...[...chapterImages.values()].map((item) => item.key)].filter(Boolean));
  const stale = oldObjects.map((row) => row.key).filter((key) => key && !keep.has(key));
  if (stale.length) {
    try { await deleteContentObjects(env, stale); } catch { /* 孤儿分块不影响阅读 */ }
  }

  return {
    status: existing ? "updated" : "imported",
    bookId,
    title,
    author,
    chapterCount: chapters.length,
    wordCount,
    contentHash,
    rawBytes: packs.reduce((sum, pack) => sum + pack.rawBytes, 0),
    compressedBytes: packs.reduce((sum, pack) => sum + pack.compressedBytes, 0),
  };
}

async function recordSyncItem(env, candidate, status, bookId, message, contentHash = null) {
  await run(env, `INSERT INTO sync_items (source_type,source_id,book_id,status,message,content_hash,updated_at)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(source_type,source_id) DO UPDATE SET
      book_id=excluded.book_id, status=excluded.status, message=excluded.message,
      content_hash=excluded.content_hash, updated_at=excluded.updated_at`,
  candidate.sourceType, String(candidate.sourceId), bookId || null, status, message || null, contentHash, new Date().toISOString());
}

function syncItemStatement(env, candidate, status, bookId, message, contentHash = null) {
  return env.DB.prepare(`INSERT INTO sync_items (source_type,source_id,book_id,status,message,content_hash,updated_at)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(source_type,source_id) DO UPDATE SET
      book_id=excluded.book_id, status=excluded.status, message=excluded.message,
      content_hash=excluded.content_hash, updated_at=excluded.updated_at`)
    .bind(candidate.sourceType, String(candidate.sourceId), bookId || null, status, message || null, contentHash, new Date().toISOString());
}

async function seenCandidates(env, candidates) {
  const seen = new Map();
  if (!candidates.length) return seen;
  const types = [...new Set(candidates.map((candidate) => candidate.sourceType))];
  // D1 bound-parameter limit is 100; chunk IDs well below it and do one
  // joined query per chunk instead of two queries per candidate.
  for (let i = 0; i < candidates.length; i += 40) {
    const chunk = candidates.slice(i, i + 40);
    const ids = [...new Set(chunk.map((candidate) => String(candidate.sourceId)))];
    const rows = await all(env, `SELECT sync_items.*, books.id AS existing_book_id,
        COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count
      FROM sync_items LEFT JOIN books ON books.id=sync_items.book_id
      WHERE sync_items.source_type IN (${types.map(() => "?").join(",")})
        AND sync_items.source_id IN (${ids.map(() => "?").join(",")})`, ...types, ...ids);
    for (const row of rows) seen.set(`${row.source_type}\u0000${row.source_id}`, row);
  }
  return seen;
}

function candidateClearlyOutsideCategories(candidate) {
  const subjects = (candidate.subjects || []).filter(Boolean);
  if (!subjects.length) return false;
  return resolveCategory({
    category: candidate.category,
    subjects,
    intro: candidate.intro,
    title: candidate.title,
  }) === "其他";
}

async function readRotation(env) {
  const row = await first(env, "SELECT * FROM sync_rotation WHERE id=1").catch(() => null);
  return {
    nextIndex: Math.max(0, Number(row?.next_index || 0) || 0),
    cycle: Math.max(1, Number(row?.cycle || 1) || 1),
  };
}

async function writeRotation(env, nextIndex, cycle) {
  await run(env, `INSERT INTO sync_rotation (id,next_index,cycle,updated_at) VALUES (1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET next_index=excluded.next_index, cycle=excluded.cycle, updated_at=excluded.updated_at`,
  nextIndex, cycle, new Date().toISOString()).catch(() => {});
}


async function readBookChapters(env, book, { sampleOnly = false } = {}) {
  const chapterRows = await all(env, `SELECT idx,title,pack_key,pack_index
    FROM chapters WHERE book_id=? ORDER BY idx`, book.id);
  let selectedRows = chapterRows;
  if (sampleOnly && chapterRows.length > 12) {
    const picks = new Set();
    for (let i = 0; i < 12; i++) picks.add(Math.round((i * (chapterRows.length - 1)) / 11));
    selectedRows = [...picks].sort((a, b) => a - b).map((index) => chapterRows[index]);
  }
  const packKeys = [...new Set(selectedRows.map((row) => row.pack_key))];
  const packs = new Map();
  for (const key of packKeys) {
    const object = await readContentObject(env, key);
    if (!object) throw new Error(`正文包缺失：${key}`);
    packs.set(key, JSON.parse(await gunzipToText(object.body)));
  }
  return selectedRows.map((row) => ({
    title: row.title,
    content: packs.get(row.pack_key)?.[row.pack_index]?.content || "",
  }));
}

async function deleteExistingBook(env, book, reason) {
  const objects = await all(env, `SELECT object_key AS key FROM content_objects WHERE book_id=?`, book.id)
    .catch(() => []);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM chapters WHERE book_id=?").bind(book.id),
    env.DB.prepare("DELETE FROM book_shelf_protection WHERE book_id=?").bind(book.id),
    env.DB.prepare("DELETE FROM books WHERE id=?").bind(book.id),
  ]).catch(() => {});
  if (objects.length) await deleteContentObjects(env, objects.map((row) => row.key)).catch(() => {});
  if (book.source_id) {
    await recordSyncItem(env, {
      sourceType: book.source_type,
      sourceId: book.source_id,
    }, "deleted", null, reason).catch(() => {});
  }
}

async function cleanupOneExistingBook(env) {
  const book = await first(env, `SELECT books.*,
      COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count
    FROM books
    WHERE (simplified_at IS NULL AND simplified_failed_at IS NULL)
       OR (vernacular_checked_at IS NULL AND vernacular_failed_at IS NULL)
    ORDER BY created_at ASC LIMIT 1`).catch(() => null);
  if (!book) return null;
  const protectedBook = Number(book.shelf_protect_count || 0) > 0;
  try {
    const needsSimplified = !book.simplified_at && !book.simplified_failed_at;
    const chapters = await readBookChapters(env, book, { sampleOnly: !needsSimplified });
    if (!needsSimplified) {
      const assessment = assessModernVernacular({ chapters });
      if (assessment.ok) {
        await run(env, "UPDATE books SET vernacular_checked_at=?, vernacular_failed_at=NULL WHERE id=?",
          new Date().toISOString(), book.id).catch(() => {});
        return { status: "vernacular-ok", bookId: book.id, title: book.title, metrics: assessment.metrics };
      }
      if (protectedBook) {
        await run(env, "UPDATE books SET published=1, vernacular_failed_at=? WHERE id=?",
          new Date().toISOString(), book.id).catch(() => {});
        return { status: "protected-kept", bookId: book.id, title: book.title, reason: assessment.reason, metrics: assessment.metrics };
      }
      await deleteExistingBook(env, book, assessment.reason);
      return { status: "deleted", bookId: book.id, title: book.title, reason: assessment.reason, metrics: assessment.metrics };
    }

    const imported = await importBook(env, {
      id: book.id,
      title: book.title,
      author: book.author,
      category: book.category,
      intro: book.intro,
      status: book.status,
      color: book.color,
      published: book.published !== 0,
      sourceType: book.source_type,
      sourceId: book.source_id,
      sourceName: book.source_name,
      sourceUrl: book.source_url,
      license: book.license,
      rating: book.rating,
      ratingCount: book.rating_count,
      popularity: book.popularity,
      qualitySource: book.quality_source,
      qualityLabel: book.quality_label,
      curatedClassic: book.source_type === "wikisource",
      chapters,
    }, { force: true, skipCoverFetch: true, requireModernVernacular: true });
    if (imported.status === "skipped" && /^shelf-protected-/.test(imported.reason || "")) {
      const column = imported.reason === "shelf-protected-classical" ? "vernacular_failed_at" : "simplified_failed_at";
      await run(env, `UPDATE books SET published=1, ${column}=? WHERE id=?`,
        new Date().toISOString(), book.id).catch(() => {});
      return { status: "protected-kept", bookId: book.id, title: book.title, reason: imported.reason };
    }
    return { status: "converted", bookId: book.id, title: imported.title };
  } catch (error) {
    if (error instanceof SkipBookError) {
      if (protectedBook) {
        const column = /古文|文言|半文半白|现代白话/.test(error.message) ? "vernacular_failed_at" : "simplified_failed_at";
        await run(env, `UPDATE books SET published=1, ${column}=? WHERE id=?`,
          new Date().toISOString(), book.id).catch(() => {});
        return { status: "protected-kept", bookId: book.id, title: book.title, reason: error.message };
      }
      await deleteExistingBook(env, book, error.message);
      return { status: "deleted", bookId: book.id, title: book.title, reason: error.message };
    }
    return { status: "error", bookId: book.id, title: book.title, reason: String(error?.message || error) };
  }
}

export async function cleanupExistingBooks(env, limit = 8) {
  const results = [];
  for (let i = 0; i < limit; i++) {
    const result = await cleanupOneExistingBook(env);
    if (!result) break;
    results.push(result);
    if (result.status === "error") break;
  }
  return results;
}

export async function seedOriginalBooks(env) {
  const results = [];
  for (const book of ORIGINAL_BOOKS) {
    const deleted = await first(env, `SELECT status FROM sync_items WHERE source_type=? AND source_id=?`,
      book.sourceType || "original", String(book.sourceId)).catch(() => null);
    if (deleted?.status === "deleted") {
      results.push({ status: "skipped", reason: "deleted", title: book.title });
      continue;
    }
    try {
      const imported = await importBook(env, book, {
        skipCoverFetch: true,
        requireModernVernacular: true,
      });
      results.push({ status: imported.status, bookId: imported.bookId, title: imported.title || book.title, reason: imported.reason || "" });
    } catch (error) {
      results.push({ status: "error", title: book.title, reason: String(error?.message || error) });
    }
  }
  return results;
}

export async function syncSources(env, options = {}) {
  if (!env.DB) throw new Error("缺少 DB 绑定");
  const rawFetch = options.fetchImpl || fetch;
  const fetchBudget = Math.min(24, Math.max(1,
    Number(options.fetchBudget || env.BOOK_SYNC_FETCH_BUDGET || SYNC_FETCH_CALL_BUDGET) || SYNC_FETCH_CALL_BUDGET));
  let fetchCalls = 0;
  const fetchImpl = async (...args) => {
    if (fetchCalls >= fetchBudget) throw new SyncBudgetError("本批子请求预算已用完，下次继续");
    fetchCalls++;
    return rawFetch(...args);
  };
  const allSources = (options.sources
    ? options.sources.map((source, index) => normalizeSource(source, index))
    : parseSourcesConfig(env.BOOK_SOURCES_JSON)).filter((item) => item.enabled);
  const sourcesPerRun = Math.min(5, Math.max(1,
    Number(options.sourcesPerRun || env.BOOK_SYNC_SOURCES_PER_RUN || SYNC_SOURCES_PER_RUN) || SYNC_SOURCES_PER_RUN));
  const maxBooksPerRun = Math.min(sourcesPerRun, Math.max(1,
    Number(options.maxBooksPerRun || env.BOOK_SYNC_MAX_BOOKS || sourcesPerRun) || sourcesPerRun));
  const maxStorageBytes = Math.min(480 * 1024 * 1024, Math.max(10 * 1024 * 1024,
    Number(options.maxStorageBytes || env.BOOK_SYNC_MAX_STORAGE_BYTES || 450 * 1024 * 1024) || 450 * 1024 * 1024));
  const [storage, rotation] = await Promise.all([
    first(env, "SELECT COALESCE(SUM(total_bytes),0) AS bytes FROM content_objects").catch(() => ({ bytes: 0 })),
    readRotation(env),
  ]);
  const totalSources = allSources.length;
  const startIndex = totalSources ? rotation.nextIndex % totalSources : 0;
  const selected = [];
  for (let i = 0; i < Math.min(sourcesPerRun, totalSources); i++) {
    selected.push(allSources[(startIndex + i) % totalSources]);
  }
  const summary = {
    startedAt: new Date().toISOString(),
    maxBooksPerRun,
    sourcesPerRun,
    totalSources,
    fetchBudget,
    fetchCalls: 0,
    estimatedSubrequests: 0,
    rotation: {
      startIndex,
      nextIndex: startIndex,
      cycle: rotation.cycle,
      selectedSources: selected.map((source) => source.name),
      completedSources: 0,
      deferredSources: [],
    },
    storageBytesBefore: Number(storage?.bytes || 0),
    sources: [],
  };
  if (summary.storageBytesBefore >= maxStorageBytes) {
    summary.skippedReason = "storage-limit";
    summary.finishedAt = new Date().toISOString();
    return summary;
  }

  summary.existingCleanup = await cleanupExistingBooks(env, 8);
  summary.existingConversion = summary.existingCleanup[0] || null;
  summary.originalSeed = await seedOriginalBooks(env);

  // One bulk state query for the whole batch.
  const stateByKey = new Map();
  if (selected.length) {
    const keys = selected.map(sourceKey);
    const rows = await all(env, `SELECT * FROM sync_state WHERE source_key IN (${keys.map(() => "?").join(",")})`, ...keys)
      .catch(() => []);
    for (const row of rows) stateByKey.set(row.source_key, row);
  }

  let importedThisRun = 0;
  let downloadAttemptsThisRun = 0;
  let completedSources = 0;

  for (const source of selected) {
    // Reserve enough calls for a list + resolve/download attempt. If the
    // previous sources used the budget, leave this source first next run.
    if (completedSources > 0 && fetchCalls > fetchBudget - 6) {
      summary.rotation.deferredSources.push(source.name);
      break;
    }
    const key = sourceKey(source);
    const state = stateByKey.get(key);
    const result = {
      name: source.name, type: source.type, imported: 0, updated: 0,
      skipped: 0, errors: 0, examined: 0, downloadAttempts: 0, deferred: false, books: [],
    };
    summary.sources.push(result);
    let sourceCompleted = false;
    try {
      const { candidates, nextCursor } = await listCandidates(source, state?.cursor || "1", fetchImpl);
      const seen = await seenCandidates(env, candidates);
      const ordered = candidates.map((candidate, index) => ({
        candidate,
        index,
        seen: seen.get(`${candidate.sourceType}\u0000${String(candidate.sourceId)}`),
      })).sort((a, b) => {
        const aDone = a.seen && (a.seen.status === "deleted" || a.seen.existing_book_id) ? 1 : 0;
        const bDone = b.seen && (b.seen.status === "deleted" || b.seen.existing_book_id) ? 1 : 0;
        return aDone - bDone || a.index - b.index;
      });
      let reachedEnd = true;
      const prefilterRecords = [];
      for (const { candidate, seen: seenRow } of ordered) {
        if (seenRow?.status === "deleted" || seenRow?.existing_book_id) { result.skipped++; continue; }
        if (result.imported + result.updated >= source.limitPerRun || importedThisRun >= maxBooksPerRun
            || result.examined >= source.maxExaminedPerRun
            || result.downloadAttempts >= SYNC_DOWNLOAD_ATTEMPTS_PER_SOURCE
            || downloadAttemptsThisRun >= SYNC_DOWNLOAD_ATTEMPTS_PER_RUN) {
          reachedEnd = false;
          break;
        }
        result.examined++;
        const shelfProtected = Number(seenRow?.shelf_protect_count || 0) > 0;
        if (!shelfProtected && candidateClearlyOutsideCategories(candidate)) {
          result.skipped++;
          prefilterRecords.push(syncItemStatement(env, candidate, "skipped", null, "不属于都市、重生、官场、言情、黑道五类，已跳过"));
          continue;
        }
        const preQuality = assessQuality(candidate);
        const qualityKnown = candidate.curatedClassic || candidate.rating != null || candidate.popularity != null;
        if (!shelfProtected && qualityKnown && !preQuality.ok) {
          result.skipped++;
          prefilterRecords.push(syncItemStatement(env, candidate, "skipped", null, preQuality.reason));
          continue;
        }
        result.downloadAttempts++;
        downloadAttemptsThisRun++;
        try {
          const bookData = await downloadCandidate(candidate, source, fetchImpl);
          const quality = assessQuality(bookData);
          if (!shelfProtected && !quality.ok) throw new SkipBookError(quality.reason);
          // Remote covers cost another external subrequest; generated covers
          // are used instead. Embedded EPUB covers are still retained.
          const imported = await importBook(env, bookData, { fetchImpl, skipCoverFetch: true, requireModernVernacular: true });
          if (imported.status === "skipped") result.skipped++;
          else {
            result[imported.status]++;
            importedThisRun++;
          }
          result.books.push({ id: imported.bookId, title: imported.title || candidate.title, status: imported.status, reason: imported.reason || "" });
          await recordSyncItem(env, candidate, imported.status, imported.bookId, imported.reason || "", imported.contentHash);
        } catch (error) {
          if (error instanceof SyncBudgetError) throw error;
          if (error instanceof SkipBookError) {
            result.skipped++;
            await recordSyncItem(env, candidate, "skipped", null, error.message);
          } else {
            result.errors++;
            await recordSyncItem(env, candidate, "error", null, String(error?.message || error).slice(0, 500));
          }
        }
      }
      if (prefilterRecords.length) await env.DB.batch(prefilterRecords).catch(() => {});
      const cursor = reachedEnd ? nextCursor : (state?.cursor || "1");
      const now = new Date().toISOString();
      await run(env, `INSERT INTO sync_state
        (source_key,cursor,last_run_at,last_status,last_message,imported_count,skipped_count,updated_at)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(source_key) DO UPDATE SET
          cursor=excluded.cursor, last_run_at=excluded.last_run_at, last_status=excluded.last_status,
          last_message=excluded.last_message,
          imported_count=sync_state.imported_count + excluded.imported_count,
          skipped_count=sync_state.skipped_count + excluded.skipped_count,
          updated_at=excluded.updated_at`,
      key, cursor, now, result.errors ? "partial" : "ok",
      `examined=${result.examined} attempts=${result.downloadAttempts} imported=${result.imported} updated=${result.updated} skipped=${result.skipped} errors=${result.errors}`,
      result.imported + result.updated, result.skipped, now);
      sourceCompleted = true;
    } catch (error) {
      if (error instanceof SyncBudgetError) {
        result.deferred = true;
        result.message = error.message;
        summary.rotation.deferredSources.push(source.name);
      } else {
        result.errors++;
        result.message = String(error?.message || error);
        const now = new Date().toISOString();
        await run(env, `INSERT INTO sync_state
          (source_key,cursor,last_run_at,last_status,last_message,imported_count,skipped_count,updated_at)
          VALUES (?,?,?,?,?,0,0,?)
          ON CONFLICT(source_key) DO UPDATE SET
            last_run_at=excluded.last_run_at, last_status=excluded.last_status,
            last_message=excluded.last_message, updated_at=excluded.updated_at`,
        key, state?.cursor || "1", now, "error", result.message.slice(0, 500), now).catch(() => {});
        // A failing source still counts as visited, otherwise one broken
        // source would block rotation forever.
        sourceCompleted = true;
      }
    }
    if (sourceCompleted) completedSources++;
    else break;
  }

  const nextIndex = totalSources ? (startIndex + completedSources) % totalSources : 0;
  const wrapped = totalSources > 0 && completedSources > 0 && startIndex + completedSources >= totalSources;
  const cycle = rotation.cycle + (wrapped ? 1 : 0);
  if (totalSources) await writeRotation(env, nextIndex, cycle);
  summary.fetchCalls = fetchCalls;
  summary.estimatedSubrequests = fetchCalls * SYNC_ESTIMATED_SUBREQUESTS_PER_FETCH;
  summary.rotation.nextIndex = nextIndex;
  summary.rotation.cycle = cycle;
  summary.rotation.completedSources = completedSources;
  summary.finishedAt = new Date().toISOString();
  return summary;
}
