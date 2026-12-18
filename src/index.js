import { renderApp } from "./ui.js";
import { gunzipToText } from "./text.js";
import { handleManualSync, runSyncWithLock } from "./manual-sync.js";
import { readContentObject } from "./storage.js";
import { CATEGORIES, normalizeCategory } from "./categories.js";
import { clearSiteSessionCookie, handleSiteLogin, isSiteAuthenticated, renderLoginPage, sitePassword } from "./auth.js";
import { handleShelfProtection } from "./shelf-protection.js";
import { seedOriginalBooks } from "./sync.js";

// 部署新版原创小说后，首次访问即在后台把正文同步进 D1（内容哈希相同自动跳过），
// 不必等凌晨定时同步或手动更新。同一 isolate 十分钟内只触发一次。
let lastOriginalSeedAt = 0;
function maybeSeedOriginals(request, env, ctx) {
  if (!env.DB || request.method !== "GET" || !ctx?.waitUntil) return;
  const now = Date.now();
  if (now - lastOriginalSeedAt < 10 * 60 * 1000) return;
  lastOriginalSeedAt = now;
  ctx.waitUntil(seedOriginalBooks(env).catch((error) => {
    lastOriginalSeedAt = 0;
    console.error("original seed failed", error);
  }));
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

function json(data, status = 200, cache = "public, max-age=60") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, ...SECURITY_HEADERS },
  });
}

function mapBook(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    category: row.category,
    intro: row.intro,
    status: row.status,
    color: row.color,
    wordCount: row.word_count,
    chapterCount: row.chapter_count,
    views: row.views,
    sourceType: row.source_type,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    license: row.license,
    rating: row.rating,
    ratingCount: row.rating_count,
    popularity: row.popularity,
    qualitySource: row.quality_source,
    qualityLabel: row.quality_label,
    shelfProtected: Number(row.shelf_protect_count || 0) > 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function all(env, sql, ...params) {
  const result = await env.DB.prepare(sql).bind(...params).all();
  return result.results || [];
}

async function first(env, sql, ...params) {
  return env.DB.prepare(sql).bind(...params).first();
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

function escapeXml(value) {
  return String(value ?? "").replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
}

function generatedCover(book) {
  const title = escapeXml(book.title || "小说");
  const author = escapeXml(book.author || "");
  const chars = [...String(book.title || "小说")];
  const lines = [];
  for (let i = 0; i < chars.length && lines.length < 4; i += 2) lines.push(chars.slice(i, i + 2).join(""));
  const tspans = lines.map((line, i) => `<tspan x="300" dy="${i === 0 ? 0 : 92}">${escapeXml(line)}</tspan>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
  <rect width="600" height="800" fill="${escapeXml(book.color || "#0f766e")}"/>
  <rect x="34" y="34" width="532" height="732" rx="24" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="3"/>
  <text x="300" y="245" text-anchor="middle" fill="#fff" font-family="Georgia,'Songti SC','SimSun',serif" font-size="78" font-weight="700">${tspans}</text>
  <text x="300" y="690" text-anchor="middle" fill="rgba(255,255,255,.88)" font-family="sans-serif" font-size="34">${author}</text>
  <title>${title}</title></svg>`;
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=86400", ...SECURITY_HEADERS },
  });
}

async function handleBooks(env, url) {
  const q = (url.searchParams.get("q") || "").trim();
  const category = normalizeCategory((url.searchParams.get("category") || "").trim(), "");
  const limit = clampInt(url.searchParams.get("limit"), 1, 60, 24);
  const offset = clampInt(url.searchParams.get("offset"), 0, 100000, 0);
  const where = [`((published=1 AND category IN (${CATEGORIES.map(() => "?").join(",")})) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))`];
  const params = [...CATEGORIES];
  if (category && category !== "全部") { where.push("category=?"); params.push(category); }
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    where.push("(title LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\' OR intro LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  const whereSql = where.join(" AND ");
  const [rows, totalRow, categoryRows] = await Promise.all([
    all(env, `SELECT books.*, COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count FROM books WHERE ${whereSql} ORDER BY COALESCE(rating,0) DESC, COALESCE(popularity,0) DESC, views DESC, updated_at DESC LIMIT ? OFFSET ?`, ...params, limit, offset),
    first(env, `SELECT COUNT(*) AS total FROM books WHERE ${whereSql}`, ...params),
    all(env, `SELECT category, COUNT(*) AS count FROM books WHERE published=1 AND category IN (${CATEGORIES.map(() => "?").join(",")}) GROUP BY category`, ...CATEGORIES),
  ]);
  return json({
    books: rows.map(mapBook),
    total: totalRow?.total || 0,
    categories: [...CATEGORIES],
    allCategories: [...CATEGORIES],
    categoryCounts: categoryRows,
    limit,
    offset,
  });
}

async function handleChapter(env, ctx, bookId, indexValue) {
  const idx = clampInt(indexValue, 0, 1000000, -1);
  if (idx < 0) return json({ error: "章节不存在" }, 404, "no-store");
  const bookRow = await first(env, "SELECT books.*, COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count FROM books WHERE books.id=? AND ((published=1 AND category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))", bookId);
  if (!bookRow) return json({ error: "小说不存在" }, 404, "no-store");
  const chapterRow = await first(env, "SELECT * FROM chapters WHERE book_id=? AND idx=?", bookId, idx);
  if (!chapterRow) return json({ error: "章节不存在" }, 404, "no-store");
  const object = await readContentObject(env, chapterRow.pack_key);
  if (!object) return json({ error: "章节正文缺失" }, 500, "no-store");
  let pack;
  try {
    pack = JSON.parse(await gunzipToText(object.body));
  } catch {
    return json({ error: "章节正文损坏" }, 500, "no-store");
  }
  const packed = pack[chapterRow.pack_index];
  if (!packed) return json({ error: "章节正文缺失" }, 500, "no-store");
  const [prev, next] = await Promise.all([
    first(env, "SELECT idx,title FROM chapters WHERE book_id=? AND idx<? ORDER BY idx DESC LIMIT 1", bookId, idx),
    first(env, "SELECT idx,title FROM chapters WHERE book_id=? AND idx>? ORDER BY idx ASC LIMIT 1", bookId, idx),
  ]);
  if (ctx?.waitUntil) {
    ctx.waitUntil(env.DB.prepare("UPDATE books SET views=views+1 WHERE id=?").bind(bookId).run().catch(() => {}));
  }
  return json({
    book: mapBook(bookRow),
    chapter: { idx, title: chapterRow.title, wordCount: chapterRow.word_count, content: packed.content, imageUrl: chapterRow.image_key ? `/chapter-image/${encodeURIComponent(bookId)}/${idx}` : null },
    prev: prev || null,
    next: next || null,
  }, 200, "public, max-age=3600");
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/api/books") maybeSeedOriginals(request, env, ctx);
    if (url.pathname === "/api/site-login") {
      if (!env.DB) return json({ error: "服务尚未完成 D1 配置" }, 503, "no-store");
      return handleSiteLogin(request, env, json);
    }
    if (!(await isSiteAuthenticated(request, env))) {
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/cover/") || url.pathname.startsWith("/chapter-image/")) {
        return json({ error: "请先输入访问密码" }, 401, "no-store");
      }
      return new Response(renderLoginPage(env.SITE_NAME || "我的书架", Boolean(sitePassword(env))), {
        status: sitePassword(env) ? 200 : 503,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'",
          ...SECURITY_HEADERS,
        },
      });
    }
    if (url.pathname === "/api/site-logout") {
      if (request.method !== "POST") return json({ error: "请求无效" }, 405, "no-store");
      const response = json({ ok: true }, 200, "no-store");
      response.headers.append("set-cookie", clearSiteSessionCookie());
      return response;
    }
    if (url.pathname === "/api/shelf-protection") {
      if (!env.DB) return json({ error: "服务尚未完成 D1 配置" }, 503, "no-store");
      return handleShelfProtection(request, env, json);
    }
    if (url.pathname === "/api/manual-sync") {
      if (!env.DB) return json({ error: "手动更新未启用" }, 503, "no-store");
      return handleManualSync(request, env, json);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "只支持读取" }, 405, "no-store");
    }
    try {
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return new Response(renderApp(env.SITE_NAME || "我的书架"), {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=300",
            "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'",
            ...SECURITY_HEADERS,
          },
        });
      }
      if (!env.DB) return json({ error: "服务尚未完成 D1 配置" }, 503, "no-store");

      if (url.pathname === "/api/health") {
        const row = await first(env, "SELECT COUNT(*) AS books, COALESCE(SUM(chapter_count),0) AS chapters FROM books WHERE ((published=1 AND category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))");
        const sync = await all(env, "SELECT source_key,last_run_at,last_status,last_message FROM sync_state ORDER BY source_key");
        const storage = await first(env, "SELECT COUNT(*) AS objects, COALESCE(SUM(byte_length),0) AS bytes, COALESCE(SUM(chunk_count),0) AS chunks FROM content_objects");
        return json({
          ok: true,
          books: row?.books || 0,
          chapters: row?.chapters || 0,
          storage: { objects: storage?.objects || 0, bytes: storage?.bytes || 0, chunks: storage?.chunks || 0 },
          sync,
        }, 200, "no-store");
      }
      if (url.pathname === "/api/books") return handleBooks(env, url);

      let match = url.pathname.match(/^\/api\/books\/([^/]+)$/);
      if (match) {
        const row = await first(env, "SELECT books.*, COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count FROM books WHERE books.id=? AND ((published=1 AND category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))", decodeURIComponent(match[1]));
        return row ? json({ book: mapBook(row) }) : json({ error: "小说不存在" }, 404, "no-store");
      }
      match = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters$/);
      if (match) {
        const bookId = decodeURIComponent(match[1]);
        const book = await first(env, "SELECT id FROM books WHERE id=? AND ((published=1 AND category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))", bookId);
        if (!book) return json({ error: "小说不存在" }, 404, "no-store");
        const chapters = await all(env, "SELECT idx,title,word_count AS wordCount FROM chapters WHERE book_id=? ORDER BY idx", bookId);
        return json({ chapters }, 200, "public, max-age=3600");
      }
      match = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/(\d+)$/);
      if (match) return handleChapter(env, ctx, decodeURIComponent(match[1]), match[2]);

      match = url.pathname.match(/^\/chapter-image\/([^/]+)\/(\d+)$/);
      if (match) {
        const bookId = decodeURIComponent(match[1]);
        const idx = Number(match[2]);
        const row = await first(env, "SELECT chapters.image_key, chapters.image_type FROM chapters JOIN books ON books.id=chapters.book_id WHERE chapters.book_id=? AND chapters.idx=? AND ((books.published=1 AND books.category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))", bookId, idx).catch(() => null);
        if (!row?.image_key) return json({ error: "配图不存在" }, 404, "no-store");
        const object = await readContentObject(env, row.image_key);
        if (!object) return json({ error: "配图不存在" }, 404, "no-store");
        return new Response(object.body, { headers: { "content-type": row.image_type || object.content_type || "image/jpeg", "cache-control": "public, max-age=604800, immutable", ...SECURITY_HEADERS } });
      }
      match = url.pathname.match(/^\/cover\/([^/]+)$/);
      if (match) {
        const row = await first(env, "SELECT books.*, COALESCE((SELECT protect_count FROM book_shelf_protection WHERE book_id=books.id),0) AS shelf_protect_count FROM books WHERE books.id=? AND ((published=1 AND category IN ('都市','重生','官场','言情','黑道')) OR EXISTS (SELECT 1 FROM book_shelf_protection WHERE book_shelf_protection.book_id=books.id AND book_shelf_protection.protect_count>0))", decodeURIComponent(match[1]));
        if (!row) return json({ error: "小说不存在" }, 404, "no-store");
        if (row.cover_key) {
          const object = await readContentObject(env, row.cover_key);
          if (object) {
            return new Response(object.body, {
              headers: {
                "content-type": row.cover_type || object.content_type || "image/jpeg",
                "cache-control": "public, max-age=604800, immutable",
                ...SECURITY_HEADERS,
              },
            });
          }
        }
        return generatedCover(row);
      }
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin")) return json({ error: "接口不存在" }, 404, "no-store");
      return new Response(renderApp(env.SITE_NAME || "我的书架"), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", ...SECURITY_HEADERS },
      });
    } catch (error) {
      console.error(error);
      return json({ error: "服务暂时不可用" }, 500, "no-store");
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runSyncWithLock(env).then(({ summary }) => {
      console.log("book source sync", JSON.stringify(summary));
    }).catch((error) => {
      console.error("book source sync failed", error);
    }));
  },
};
