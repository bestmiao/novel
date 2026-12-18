#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseSourcesConfig } from "../src/sources.js";
import { syncSources } from "../src/sync.js";
import { parseArgs } from "./books.mjs";
import { createLocalEnv, createRemoteEnv, createWranglerLocalEnv } from "./lib/storage.mjs";

const ROOT = resolve(import.meta.dirname, "..");

async function main() {
  const { options } = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(`公开书源手动同步（生产环境由 Worker Cron 每天自动执行）

  npm run sync:sources -- --remote
  npm run sync:sources -- --local
  npm run sync:sources -- --remote --config ./sources.json
  npm run sync:sources -- --remote --source gutenberg --limit 2

只允许 gutenberg / standard-ebooks / internet-archive / opds / rss 公开或授权来源。`);
    return;
  }

  let configValue = process.env.BOOK_SOURCES_JSON || "";
  if (options.config) configValue = readFileSync(resolve(options.config), "utf8");
  let sources = parseSourcesConfig(configValue);
  if (options.source) {
    sources = sources.filter((source) => source.type === options.source || source.name === options.source);
    if (!sources.length) throw new Error(`配置中没有书源：${options.source}`);
  }
  if (options.limit) sources = sources.map((source) => ({ ...source, limitPerRun: Number(options.limit) }));

  const env = options.remote
    ? createRemoteEnv({ database: options.database || "novel-db" })
    : options.wranglerLocal
      ? createWranglerLocalEnv({ database: options.database || "novel-db" })
      : createLocalEnv(typeof options.local === "string" ? resolve(options.local) : join(ROOT, ".local-data"));

  console.log(options.remote ? "同步到远程 D1…" : options.wranglerLocal ? "同步到 Wrangler 本地 D1…" : "同步到本地模拟环境…");
  const summary = await syncSources(env, { sources });
  for (const source of summary.sources) {
    console.log(`${source.name}：检查 ${source.examined}，导入 ${source.imported}，更新 ${source.updated}，跳过 ${source.skipped}，错误 ${source.errors}`);
    for (const book of source.books) console.log(`  - ${book.status} ${book.title}（${book.id}）${book.reason ? ` ${book.reason}` : ""}`);
    if (source.message) console.log(`  错误：${source.message}`);
  }
  env.DB.close?.();
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
