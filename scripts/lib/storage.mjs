import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = resolve(import.meta.dirname, "../..");

function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Uint8Array || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = value instanceof Uint8Array
      ? value
      : value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return `X'${Buffer.from(bytes).toString("hex")}'`;
  }
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function inlineSql(sql, params = []) {
  let index = 0;
  return sql.replace(/\?/g, () => sqlLiteral(params[index++]));
}

class LocalStatement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new LocalStatement(this.db, this.sql, params); }
  async first() { return this.db.prepare(this.sql).get(...this.params) || null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.params) }; }
  async run() {
    const result = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(result.changes || 0) } };
  }
}

class LocalDb {
  constructor(dir) {
    mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(join(dir, "novel.sqlite"));
    this.db.exec("PRAGMA foreign_keys=ON;");
    const migrationsDir = join(ROOT, "migrations");
    this.db.exec("CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const applied = new Set(this.db.prepare("SELECT name FROM local_migrations").all().map((row) => row.name));
    for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
      if (applied.has(file)) continue;
      this.db.exec(readFileSync(join(migrationsDir, file), "utf8"));
      this.db.prepare("INSERT OR IGNORE INTO local_migrations (name, applied_at) VALUES (?, ?)")
        .run(file, new Date().toISOString());
    }
  }
  prepare(sql) { return new LocalStatement(this.db, sql); }
  async batch(statements) {
    this.db.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.db.exec("COMMIT");
      return results;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  close() { this.db.close(); }
}

export function createLocalEnv(dir = join(ROOT, ".local-data")) {
  const absolute = resolve(dir);
  return { DB: new LocalDb(absolute), localDir: absolute };
}

function wranglerArgs(args) {
  const bin = process.env.WRANGLER_BIN;
  if (bin) return { command: bin, args };
  return { command: process.platform === "win32" ? "npx.cmd" : "npx", args: ["wrangler", ...args] };
}

export function runWrangler(args, { capture = false } = {}) {
  const { command, args: finalArgs } = wranglerArgs(args);
  const result = spawnSync(command, finalArgs, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Wrangler 执行失败：${command} ${finalArgs.join(" ")}\n${result.stdout || ""}\n${result.stderr || ""}`.trim());
  }
  return result.stdout || "";
}

function parseWranglerJson(stdout) {
  const text = String(stdout || "").trim();
  const starts = [text.indexOf("["), text.indexOf("{")].filter((n) => n >= 0);
  if (!starts.length) return [];
  const start = Math.min(...starts);
  for (let end = text.length; end > start; end--) {
    try { return JSON.parse(text.slice(start, end)); } catch { /* try shorter */ }
  }
  throw new Error(`无法解析 Wrangler JSON 输出：${text.slice(0, 500)}`);
}

class RemoteStatement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new RemoteStatement(this.db, this.sql, params); }
  async first() { return (await this.all()).results[0] || null; }
  async all() {
    const stdout = runWrangler([
      "d1", "execute", this.db.database, `--${this.db.mode}`, "--json",
      "--command", inlineSql(this.sql, this.params),
    ], { capture: true });
    const parsed = parseWranglerJson(stdout);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    return { results: first?.results || [] };
  }
  async run() {
    runWrangler([
      "d1", "execute", this.db.database, `--${this.db.mode}`,
      "--command", inlineSql(this.sql, this.params),
    ], { capture: true });
    return { success: true };
  }
}

class RemoteDb {
  constructor(database, mode = "remote") { this.database = database; this.mode = mode; }
  prepare(sql) { return new RemoteStatement(this, sql); }
  async batch(statements) {
    if (!statements.length) return [];
    const sql = statements.map((statement) => inlineSql(statement.sql, statement.params)).join(";\n") + ";";
    const dir = join(ROOT, ".import-tmp");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `batch-${Date.now()}-${Math.random().toString(16).slice(2)}.sql`);
    writeFileSync(file, sql);
    try {
      runWrangler(["d1", "execute", this.database, `--${this.mode}`, "--file", file], { capture: true });
    } finally {
      rmSync(file, { force: true });
    }
    return statements.map(() => ({ success: true }));
  }
}

export function createRemoteEnv({ database = "novel-db" } = {}) {
  return { DB: new RemoteDb(database, "remote") };
}

export function createWranglerLocalEnv({ database = "novel-db" } = {}) {
  return { DB: new RemoteDb(database, "local") };
}
