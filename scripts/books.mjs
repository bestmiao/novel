#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { decodeTextBytes, parseEpub, splitChapters } from "../src/text.js";
import { importBook } from "../src/sync.js";
import { createLocalEnv, createRemoteEnv, createWranglerLocalEnv } from "./lib/storage.mjs";
import { normalizeAudience, resolveCategoryAndAudience } from "../src/categories.js";

const ROOT = resolve(import.meta.dirname, "..");

const DEMO_BOOKS = [
  { file: "chang-an-ye-hua.txt", title: "长安夜话", author: "林青", category: "官场", audience: "male", intro: "雨夜长安，旧案重开。少年掌柜与女捕快追查官场跨越十年的秘密。", status: "连载中", color: "#0f766e" },
  { file: "shan-hai-shi-yi.txt", title: "山海拾遗", author: "林青", category: "重生", audience: "male", intro: "重生回到海边小镇，一封旧信牵出山与海之间失落的路。", status: "已完结", color: "#7c3f21" },
  { file: "xing-he-yuan-zheng.txt", title: "星河远征", author: "顾远", category: "都市", audience: "male", intro: "都市深夜的信号站收到一条从未记录过的航线，邀请众人走向无声星域。", status: "连载中", color: "#274c77" },
  { file: "ren-jian-yan-huo.txt", title: "人间烟火", author: "苏晚", category: "现代言情", audience: "female", intro: "老巷尽头的面馆，收留每一个深夜归人，也收留一段慢慢靠近的感情。", status: "已完结", color: "#9a3412" },
  { file: "jin-se-wei-yang.txt", title: "锦瑟未央", author: "沈清辞", category: "古代言情", audience: "female", intro: "上元灯会初逢，旧婚约重提。她想退婚，他却想陪她再看一次灯。", status: "连载中", color: "#9f1239" },
  { file: "wan-feng-yu-ni.txt", title: "晚风与你", author: "苏念", category: "甜宠", audience: "female", intro: "深夜咖啡馆、雨天的一把伞，和一杯记得她口味的热可可。", status: "已完结", color: "#be185d" },
  { file: "chun-ri-xin-xiang.txt", title: "春日信箱", author: "林小满", category: "青春校园", audience: "female", intro: "旧信箱里的无名信，牵出同桌藏了很久的秘密。", status: "连载中", color: "#15803d" },
  { file: "ta-de-xin-gong-pai.txt", title: "她的新工牌", author: "唐宜", category: "职场", audience: "female", intro: "从弄丢工牌的新人，到写下自己名字的项目骨干。", status: "已完结", color: "#7c3aed" },
];

export function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) { positional.push(arg); continue; }
    const [rawKey, inlineValue] = arg.slice(2).split("=", 2);
    const key = rawKey.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (inlineValue !== undefined) options[key] = inlineValue;
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) options[key] = argv[++i];
    else options[key] = true;
  }
  return { positional, options };
}

function targetEnv(options) {
  if (options.remote) {
    return { env: createRemoteEnv({ database: options.database || "novel-db" }), label: "远程 D1" };
  }
  if (options.wranglerLocal) {
    return { env: createWranglerLocalEnv({ database: options.database || "novel-db" }), label: "Wrangler 本地 D1" };
  }
  const dir = typeof options.local === "string" ? resolve(options.local) : join(ROOT, ".local-data");
  return { env: createLocalEnv(dir), label: `本地 ${dir}` };
}

function mimeForCover(path) {
  const ext = extname(path).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

export async function parseLocalBook(file, options = {}) {
  const path = resolve(file);
  const data = readFileSync(path);
  const ext = extname(path).toLowerCase();
  let parsed;
  if (ext === ".epub") parsed = await parseEpub(data);
  else if (ext === ".txt" || ext === ".text" || ext === ".md") {
    parsed = { chapters: splitChapters(decodeTextBytes(data), options.title || basename(path, ext)) };
  } else {
    throw new Error("只支持 TXT / EPUB 文件");
  }
  let cover = parsed.cover || null;
  if (options.cover) {
    const coverPath = resolve(options.cover);
    cover = { data: readFileSync(coverPath), type: mimeForCover(coverPath), name: basename(coverPath) };
  }
  const title = options.title || parsed.title || basename(path, ext);
  const intro = options.intro || parsed.intro || "";
  const { category, audience } = resolveCategoryAndAudience({
    category: options.category || parsed.subjects?.[0],
    audience: options.audience,
    subjects: parsed.subjects || [],
    intro,
    title,
  });
  return {
    id: options.id || undefined,
    title,
    author: options.author || parsed.author || "佚名",
    category,
    audience,
    intro,
    status: options.status || "连载中",
    color: options.color || undefined,
    published: options.draft ? false : true,
    sourceType: "local",
    sourceId: options.sourceId || null,
    sourceName: "本地导入",
    license: options.license || "",
    cover,
    chapters: parsed.chapters,
  };
}

async function queryAll(env, sql, ...params) {
  const result = await env.DB.prepare(sql).bind(...params).all();
  return result.results || [];
}

async function queryFirst(env, sql, ...params) {
  return env.DB.prepare(sql).bind(...params).first();
}

function printImportResult(result, label) {
  const ratio = result.rawBytes ? Math.round((1 - result.compressedBytes / result.rawBytes) * 100) : 0;
  console.log(`${label}：${result.status} ${result.title || result.bookId}（${result.bookId}）`);
  if (result.chapterCount) {
    console.log(`章节 ${result.chapterCount}，字数 ${result.wordCount}，正文 ${(result.rawBytes / 1024).toFixed(1)}KB → gzip ${(result.compressedBytes / 1024).toFixed(1)}KB（省 ${ratio}%）`);
  }
  if (result.reason) console.log(`原因：${result.reason}`);
}

async function commandImport(positional, options) {
  const file = positional[0];
  if (!file) throw new Error("用法：npm run import -- <file.txt|file.epub> --remote --title 书名 --author 作者 --category 分类");
  const book = await parseLocalBook(file, options);
  if (options.dryRun) {
    const chars = book.chapters.reduce((sum, chapter) => sum + chapter.content.length, 0);
    console.log(`试运行：${book.title} / ${book.author}，识别 ${book.chapters.length} 章，正文约 ${chars} 字`);
    console.log(book.chapters.slice(0, 10).map((chapter, i) => `${i + 1}. ${chapter.title}`).join("\n"));
    return;
  }
  const { env, label } = targetEnv(options);
  const result = await importBook(env, book, { force: Boolean(options.force) });
  printImportResult(result, label);
  env.DB.close?.();
}

async function commandSeedDemo(options) {
  const { env, label } = targetEnv(options);
  for (const demo of DEMO_BOOKS) {
    const book = await parseLocalBook(join(ROOT, "examples/demo", demo.file), demo);
    book.sourceType = "demo";
    book.sourceId = demo.file;
    book.sourceName = "原创演示";
    book.license = "原创演示文本";
    const result = await importBook(env, book, { force: Boolean(options.force) });
    printImportResult(result, label);
  }
  env.DB.close?.();
}

async function commandList(options) {
  const { env, label } = targetEnv(options);
  const rows = await queryAll(env, "SELECT id,title,author,category,audience,chapter_count,published,source_name,updated_at FROM books ORDER BY updated_at DESC");
  console.log(label);
  if (!rows.length) console.log("暂无小说");
  for (const row of rows) {
    console.log(`${row.published ? "已发布" : "草稿"}  ${row.title}  ${row.author}  ${row.audience === "female" ? "女频" : row.audience === "male" ? "男频" : "通用"}·${row.category}  ${row.chapter_count}章  ${row.id}  ${row.source_name || ""}`);
  }
  env.DB.close?.();
}

async function commandPublish(positional, options, published) {
  const id = positional[0];
  if (!id) throw new Error("缺少小说 ID");
  const { env, label } = targetEnv(options);
  await env.DB.prepare("UPDATE books SET published=?, updated_at=? WHERE id=?")
    .bind(published ? 1 : 0, new Date().toISOString(), id).run();
  console.log(`${label}：${id} 已${published ? "发布" : "下架"}`);
  env.DB.close?.();
}

async function commandUpdate(positional, options) {
  const id = positional[0];
  if (!id) throw new Error("缺少小说 ID");
  const fields = {
    title: options.title,
    author: options.author,
    category: options.category,
    audience: options.audience === undefined ? undefined : normalizeAudience(options.audience),
    intro: options.intro,
    status: options.status,
    color: options.color,
    license: options.license,
  };
  let entries = Object.entries(fields).filter(([, value]) => value !== undefined && value !== true);
  if (!entries.length) throw new Error("没有要更新的字段，可用 --title --author --category --audience --intro --status --color --license");
  const { env, label } = targetEnv(options);
  if (fields.category !== undefined || fields.audience !== undefined) {
    const existing = await queryFirst(env, "SELECT title,author,category,audience,intro FROM books WHERE id=?", id);
    if (!existing) throw new Error(`小说不存在：${id}`);
    const resolved = resolveCategoryAndAudience({
      category: fields.category ?? existing.category,
      audience: fields.audience ?? existing.audience,
      title: fields.title ?? existing.title,
      intro: fields.intro ?? existing.intro,
    });
    fields.category = resolved.category;
    fields.audience = resolved.audience;
    entries = Object.entries(fields).filter(([, value]) => value !== undefined && value !== true);
  }
  const sql = `UPDATE books SET ${entries.map(([key]) => `${key}=?`).join(",")}, updated_at=? WHERE id=?`;
  await env.DB.prepare(sql).bind(...entries.map(([, value]) => value), new Date().toISOString(), id).run();
  console.log(`${label}：${id} 已更新`);
  env.DB.close?.();
}

async function commandDelete(positional, options) {
  const id = positional[0];
  if (!id) throw new Error("缺少小说 ID");
  const { env, label } = targetEnv(options);
  const book = await queryFirst(env, "SELECT * FROM books WHERE id=?", id);
  if (!book) throw new Error(`小说不存在：${id}`);
  const objects = await queryAll(env, "SELECT object_key AS key FROM content_objects WHERE book_id=?", id);
  const keys = objects.map((row) => row.key);
  const statements = [
    env.DB.prepare("DELETE FROM chapters WHERE book_id=?").bind(id),
    env.DB.prepare("DELETE FROM books WHERE id=?").bind(id),
  ];
  for (const key of keys) {
    statements.push(env.DB.prepare("DELETE FROM content_chunks WHERE object_key=?").bind(key));
    statements.push(env.DB.prepare("DELETE FROM content_objects WHERE object_key=?").bind(key));
  }
  for (let i = 0; i < statements.length; i += 40) {
    await env.DB.batch(statements.slice(i, i + 40));
  }
  if (book.source_id) {
    await env.DB.prepare(`INSERT INTO sync_items (source_type,source_id,book_id,status,message,content_hash,updated_at)
      VALUES (?,?,NULL,'deleted','本地脚本删除',NULL,?)
      ON CONFLICT(source_type,source_id) DO UPDATE SET book_id=NULL,status='deleted',message='本地脚本删除',updated_at=excluded.updated_at`)
      .bind(book.source_type, book.source_id, new Date().toISOString()).run().catch(() => {});
  }
  console.log(`${label}：已删除 ${book.title}（${id}）及 ${keys.length} 个 D1 内容对象`);
  env.DB.close?.();
}

function help() {
  console.log(`小说本地管理脚本（无后台页面）

导入 TXT/EPUB：
  npm run import -- ./book.epub --remote --audience 男频 --category 都市
  npm run import -- ./book.txt --remote --title 书名 --author 作者 --audience 女频 --category 现代言情 --cover ./cover.jpg
  npm run import -- ./book.txt --dry-run

演示数据：
  npm run seed:demo -- --remote
  npm run seed:demo -- --local

管理：
  npm run books -- list --remote
  npm run books -- update <id> --remote --audience 女频 --category 古代言情 --status 已完结
  npm run books -- publish <id> --remote
  npm run books -- unpublish <id> --remote
  npm run books -- delete <id> --remote

不加 --remote 时默认写入本地 .local-data 模拟环境；--wrangler-local 写入 wrangler dev 使用的本地 D1。`);
}

export async function main(argv = process.argv.slice(2)) {
  const { positional, options } = parseArgs(argv);
  const command = positional.shift() || "help";
  if (command === "help" || options.help) return help();
  if (command === "import") return commandImport(positional, options);
  if (command === "seed-demo") return commandSeedDemo(options);
  if (command === "list") return commandList(options);
  if (command === "publish") return commandPublish(positional, options, true);
  if (command === "unpublish") return commandPublish(positional, options, false);
  if (command === "update") return commandUpdate(positional, options);
  if (command === "delete") return commandDelete(positional, options);
  throw new Error(`未知命令：${command}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
