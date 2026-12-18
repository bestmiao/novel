// D1-only 内容存储：gzip 章节包与封面拆成小 BLOB 分块，避免单行过大。
// 32KiB 分块经本地脚本转成 SQL hex 字面量后仍低于 D1 单条 SQL 长度限制。
export const CONTENT_CHUNK_BYTES = 32 * 1024;
export const MAX_COVER_BYTES = 512 * 1024;

function asBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Uint8Array.from(data);
  throw new Error("D1 内容必须是二进制数据");
}

export function chunkBytes(data, chunkBytes = CONTENT_CHUNK_BYTES) {
  const bytes = asBytes(data);
  if (!bytes.length) return [new Uint8Array()];
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
    chunks.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkBytes)));
  }
  return chunks;
}

async function batch(env, statements, size = 40) {
  for (let i = 0; i < statements.length; i += size) {
    await env.DB.batch(statements.slice(i, i + size));
  }
}

export async function putContentObject(env, { key, bookId, kind, contentType = null, data }) {
  const bytes = asBytes(data);
  const chunks = chunkBytes(bytes);
  const now = new Date().toISOString();
  const statements = [
    env.DB.prepare("DELETE FROM content_chunks WHERE object_key=?").bind(key),
    env.DB.prepare(`INSERT INTO content_objects
      (object_key,book_id,kind,content_type,byte_length,chunk_count,created_at)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(object_key) DO UPDATE SET
        book_id=excluded.book_id, kind=excluded.kind, content_type=excluded.content_type,
        byte_length=excluded.byte_length, chunk_count=excluded.chunk_count, created_at=excluded.created_at`)
      .bind(key, bookId, kind, contentType, bytes.length, chunks.length, now),
  ];
  chunks.forEach((chunk, index) => {
    statements.push(env.DB.prepare(
      "INSERT INTO content_chunks (object_key,chunk_index,data,byte_length) VALUES (?,?,?,?)",
    ).bind(key, index, chunk, chunk.length));
  });
  await batch(env, statements);
  return { key, byteLength: bytes.length, chunkCount: chunks.length };
}

export async function readContentObject(env, key) {
  if (!key) return null;
  const meta = await env.DB.prepare(
    "SELECT object_key,book_id,kind,content_type,byte_length,chunk_count FROM content_objects WHERE object_key=?",
  ).bind(key).first();
  if (!meta) return null;
  const result = await env.DB.prepare(
    "SELECT chunk_index,data,byte_length FROM content_chunks WHERE object_key=? ORDER BY chunk_index",
  ).bind(key).all();
  const rows = result.results || [];
  if (rows.length !== meta.chunk_count) return null;
  const bytes = new Uint8Array(meta.byte_length);
  let offset = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].chunk_index !== i) return null;
    const chunk = asBytes(rows[i].data);
    if (chunk.length !== rows[i].byte_length || offset + chunk.length > bytes.length) return null;
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (offset !== bytes.length) return null;
  return { ...meta, data: bytes, body: new Blob([bytes]).stream() };
}

export async function deleteContentObjects(env, keys) {
  const unique = [...new Set((keys || []).filter(Boolean))];
  if (!unique.length) return 0;
  const statements = [];
  for (const key of unique) {
    statements.push(env.DB.prepare("DELETE FROM content_chunks WHERE object_key=?").bind(key));
    statements.push(env.DB.prepare("DELETE FROM content_objects WHERE object_key=?").bind(key));
  }
  await batch(env, statements);
  return unique.length;
}
