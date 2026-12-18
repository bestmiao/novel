const MAX_BOOK_IDS = 200;

function cleanBookIds(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values
    .filter((value) => typeof value === "string")
    .map((value) => value.trim())
    .filter((value) => value && value.length <= 200))]
    .slice(0, MAX_BOOK_IDS);
}

export async function shelfProtectionCount(env, bookId) {
  if (!env?.DB || !bookId) return 0;
  const row = await env.DB.prepare(
    "SELECT protect_count FROM book_shelf_protection WHERE book_id=?",
  ).bind(bookId).first().catch(() => null);
  return Math.max(0, Number(row?.protect_count || 0) || 0);
}

export async function isShelfProtected(env, bookId) {
  return (await shelfProtectionCount(env, bookId)) > 0;
}

/**
 * 只保存 book_id + protect_count，不保存用户身份、设备标识或阅读记录。
 * 客户端用本地 reported 标记保证同一浏览器书架只上报一次；不同浏览器
 * 各自计数，移出书架时各自减一，计数清零后才允许按规则清理。
 */
export async function updateShelfProtection(env, action, rawBookIds) {
  if (!env?.DB) throw new Error("缺少 DB 绑定");
  if (action !== "protect" && action !== "unprotect") {
    return { error: "请求无效", status: 400 };
  }
  const bookIds = cleanBookIds(rawBookIds);
  if (!bookIds.length) return { error: "缺少书籍", status: 400 };

  const placeholders = bookIds.map(() => "?").join(",");
  const existingResult = await env.DB.prepare(
    `SELECT id FROM books WHERE id IN (${placeholders})`,
  ).bind(...bookIds).all();
  const existing = new Set((existingResult.results || []).map((row) => row.id));
  const found = bookIds.filter((id) => existing.has(id));
  const missing = bookIds.filter((id) => !existing.has(id));
  const now = new Date().toISOString();
  const statements = [];

  for (const bookId of found) {
    if (action === "protect") {
      statements.push(env.DB.prepare(`INSERT INTO book_shelf_protection (book_id, protect_count, updated_at)
        VALUES (?, 1, ?)
        ON CONFLICT(book_id) DO UPDATE SET
          protect_count = book_shelf_protection.protect_count + 1,
          updated_at = excluded.updated_at`).bind(bookId, now));
      // 已加入书架的书即使此前因低分等原因被下架，也恢复可读。
      statements.push(env.DB.prepare(
        "UPDATE books SET published=1 WHERE id=?",
      ).bind(bookId));
    } else {
      statements.push(env.DB.prepare(`INSERT INTO book_shelf_protection (book_id, protect_count, updated_at)
        VALUES (?, 0, ?)
        ON CONFLICT(book_id) DO UPDATE SET
          protect_count = MAX(book_shelf_protection.protect_count - 1, 0),
          updated_at = excluded.updated_at`).bind(bookId, now));
    }
  }
  if (statements.length) await env.DB.batch(statements);

  if (action === "unprotect" && found.length) {
    const foundPlaceholders = found.map(() => "?").join(",");
    // 保护清零后，繁转简/古文检测失败的书恢复到可清理状态；仍有其他书架保护时不清。
    await env.DB.prepare(`UPDATE books SET simplified_failed_at=NULL, vernacular_failed_at=NULL
      WHERE id IN (${foundPlaceholders})
        AND NOT EXISTS (
          SELECT 1 FROM book_shelf_protection
          WHERE book_shelf_protection.book_id = books.id
            AND book_shelf_protection.protect_count > 0
        )`).bind(...found).run().catch(() => {});
    await env.DB.prepare(
      `DELETE FROM book_shelf_protection WHERE protect_count=0 AND book_id IN (${foundPlaceholders})`,
    ).bind(...found).run().catch(() => {});
  }

  const counts = {};
  if (found.length) {
    const foundPlaceholders = found.map(() => "?").join(",");
    const rows = await env.DB.prepare(
      `SELECT book_id, protect_count FROM book_shelf_protection WHERE book_id IN (${foundPlaceholders})`,
    ).bind(...found).all();
    for (const id of found) counts[id] = 0;
    for (const row of rows.results || []) counts[row.book_id] = Number(row.protect_count || 0);
  }
  return { ok: true, action, bookIds: found, missing, counts };
}

export async function handleShelfProtection(request, env, json) {
  if (request.method !== "POST") return json({ error: "请求无效" }, 405, "no-store");
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "请求无效" }, 400, "no-store");
  }
  const result = await updateShelfProtection(env, body?.action, body?.bookIds);
  if (result.error) return json({ error: result.error }, result.status || 400, "no-store");
  return json(result, 200, "no-store");
}
