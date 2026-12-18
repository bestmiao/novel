import { countWords, gzipText, makeBookId, packChapters, sha256Hex } from "./text.js";
import { downloadCandidate, fetchLimited, listCandidates, normalizeSource, parseSourcesConfig, SkipBookError, sourceKey } from "./sources.js";
import { deleteContentObjects, MAX_COVER_BYTES, putContentObject } from "./storage.js";
import { resolveCategory } from "./categories.js";

const COLORS = ["#0f766e", "#7c3f21", "#274c77", "#9a3412", "#365314", "#6d28d9", "#9f1239", "#155e75"];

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

export async function importBook(env, input, options = {}) {
  if (!env.DB) throw new Error("缺少 DB 绑定");
  const chapters = (input.chapters || []).filter((chapter) => chapter?.content?.trim());
  if (!chapters.length) throw new SkipBookError("没有可导入章节");
  const title = String(input.title || "未命名").trim();
  const author = String(input.author || "").trim();
  const sourceType = String(input.sourceType || "local");
  const sourceId = input.sourceId ? String(input.sourceId) : null;
  const contentHash = await sha256Hex(chapters.map((c) => `${c.title}\n${c.content}`).join("\n\u0000\n"));

  let existing = null;
  if (sourceId) existing = await first(env, "SELECT * FROM books WHERE source_type=? AND source_id=?", sourceType, sourceId);
  if (!existing && input.id) existing = await first(env, "SELECT * FROM books WHERE id=?", input.id);
  if (!existing) {
    existing = await first(
      env,
      "SELECT * FROM books WHERE lower(title)=lower(?) AND lower(author)=lower(?) LIMIT 1",
      title,
      author,
    );
    if (existing && sourceId && existing.source_id && existing.source_id !== sourceId) {
      return { status: "skipped", reason: "duplicate-title-author", bookId: existing.id, contentHash };
    }
  }
  if (existing?.content_hash === contentHash && !options.force) {
    return { status: "skipped", reason: "unchanged", bookId: existing.id, contentHash };
  }

  const bookId = existing?.id || input.id || makeBookId(sourceType, sourceId || "", title, author);
  const version = contentHash.slice(0, 12);
  const packs = packChapters(chapters, bookId, version);
  const oldObjects = existing
    ? await all(env, "SELECT DISTINCT pack_key AS key FROM chapters WHERE book_id=?", bookId)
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
  if (!coverData && input.coverUrl) {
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

  const now = new Date().toISOString();
  const wordCount = chapters.reduce((sum, chapter) => sum + countWords(chapter.content), 0);
  const published = input.published === false ? 0 : 1;
  const category = resolveCategory(input);
  if (category === "其他") throw new SkipBookError("分类只能是都市、重生、官场、言情、黑道");
  const audience = "male";
  const statements = [
    env.DB.prepare(`INSERT INTO books (
      id,title,author,category,audience,intro,status,cover_key,cover_type,color,word_count,chapter_count,views,published,
      source_type,source_id,source_name,source_url,license,content_hash,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      title=excluded.title, author=excluded.author, category=excluded.category, audience=excluded.audience, intro=excluded.intro,
      status=excluded.status, cover_key=excluded.cover_key, cover_type=excluded.cover_type, color=excluded.color,
      word_count=excluded.word_count, chapter_count=excluded.chapter_count, published=excluded.published,
      source_type=excluded.source_type, source_id=excluded.source_id, source_name=excluded.source_name,
      source_url=excluded.source_url, license=excluded.license, content_hash=excluded.content_hash,
      updated_at=excluded.updated_at`).bind(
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
    ),
    env.DB.prepare("DELETE FROM chapters WHERE book_id=?").bind(bookId),
  ];
  for (const pack of packs) {
    for (const chapter of pack.chapters) {
      statements.push(env.DB.prepare(
        "INSERT INTO chapters (book_id,idx,title,word_count,pack_key,pack_index) VALUES (?,?,?,?,?,?)",
      ).bind(bookId, chapter.idx, chapter.title, chapter.wordCount, chapter.packKey, chapter.packIndex));
    }
  }
  for (let i = 0; i < statements.length; i += 80) {
    await env.DB.batch(statements.slice(i, i + 80));
  }

  const keep = new Set([...packs.map((pack) => pack.key), coverKey].filter(Boolean));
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

export async function syncSources(env, options = {}) {
  if (!env.DB) throw new Error("缺少 DB 绑定");
  const fetchImpl = options.fetchImpl || fetch;
  const sources = options.sources
    ? options.sources.map((source, index) => normalizeSource(source, index))
    : parseSourcesConfig(env.BOOK_SOURCES_JSON);
  const maxBooksPerRun = Math.min(20, Math.max(1, Number(options.maxBooksPerRun || env.BOOK_SYNC_MAX_BOOKS || 6) || 6));
  const maxStorageBytes = Math.min(480 * 1024 * 1024, Math.max(10 * 1024 * 1024,
    Number(options.maxStorageBytes || env.BOOK_SYNC_MAX_STORAGE_BYTES || 450 * 1024 * 1024) || 450 * 1024 * 1024));
  const storage = await first(env, "SELECT COALESCE(SUM(total_bytes),0) AS bytes FROM content_objects").catch(() => ({ bytes: 0 }));
  const summary = {
    startedAt: new Date().toISOString(),
    maxBooksPerRun,
    storageBytesBefore: Number(storage?.bytes || 0),
    sources: [],
  };
  if (summary.storageBytesBefore >= maxStorageBytes) {
    summary.skippedReason = "storage-limit";
    summary.finishedAt = new Date().toISOString();
    return summary;
  }
  let importedThisRun = 0;

  for (const source of sources.filter((item) => item.enabled)) {
    if (importedThisRun >= maxBooksPerRun) break;
    const key = sourceKey(source);
    const state = await first(env, "SELECT * FROM sync_state WHERE source_key=?", key);
    const result = { name: source.name, type: source.type, imported: 0, updated: 0, skipped: 0, errors: 0, examined: 0, books: [] };
    summary.sources.push(result);
    try {
      const { candidates, nextCursor } = await listCandidates(source, state?.cursor || "1", fetchImpl);
      let reachedEnd = true;
      for (const candidate of candidates) {
        if (result.imported + result.updated >= source.limitPerRun || importedThisRun >= maxBooksPerRun) { reachedEnd = false; break; }
        if (result.examined >= source.maxExaminedPerRun) { reachedEnd = false; break; }
        result.examined++;
        const seen = await first(
          env,
          "SELECT * FROM sync_items WHERE source_type=? AND source_id=?",
          candidate.sourceType,
          String(candidate.sourceId),
        );
        if (seen?.status === "deleted") { result.skipped++; continue; }
        if (seen && ["imported", "updated", "skipped"].includes(seen.status) && seen.book_id) {
          const book = await first(env, "SELECT id FROM books WHERE id=?", seen.book_id);
          if (book) { result.skipped++; continue; }
        }
        try {
          const bookData = await downloadCandidate(candidate, source, fetchImpl);
          const imported = await importBook(env, bookData, { fetchImpl });
          if (imported.status === "skipped") result.skipped++;
          else {
            result[imported.status]++;
            importedThisRun++;
          }
          result.books.push({ id: imported.bookId, title: candidate.title, status: imported.status, reason: imported.reason || "" });
          await recordSyncItem(env, candidate, imported.status, imported.bookId, imported.reason || "", imported.contentHash);
        } catch (error) {
          if (error instanceof SkipBookError) {
            result.skipped++;
            await recordSyncItem(env, candidate, "skipped", null, error.message);
          } else {
            result.errors++;
            await recordSyncItem(env, candidate, "error", null, String(error?.message || error).slice(0, 500));
          }
        }
      }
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
      `examined=${result.examined} imported=${result.imported} updated=${result.updated} skipped=${result.skipped} errors=${result.errors}`,
      result.imported + result.updated, result.skipped, now);
    } catch (error) {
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
    }
  }
  summary.finishedAt = new Date().toISOString();
  return summary;
}
