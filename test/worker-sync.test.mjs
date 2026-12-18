import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import worker from "../src/index.js";
import { importBook, syncSources } from "../src/sync.js";
import { createLocalEnv, inlineSql } from "../scripts/lib/storage.mjs";
import { CONTENT_CHUNK_BYTES } from "../src/storage.js";
import { makeEpub } from "./helpers.mjs";

function tempEnv(t) {
  const dir = mkdtempSync(join(tmpdir(), "novel-env-"));
  const env = createLocalEnv(dir);
  env.SITE_NAME = "我的书架";
  env.SITE_PASSWORD = "site-test-password";
  t.after(() => {
    env.DB.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return env;
}

const authCookies = new WeakMap();
async function fetchAuthed(env, request, ctx = {}) {
  if (!authCookies.has(env)) {
    const login = await worker.fetch(new Request("https://novel.test/api/site-login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: env.SITE_PASSWORD }),
    }), env, {});
    assert.equal(login.status, 200);
    authCookies.set(env, login.headers.get("set-cookie").split(";")[0]);
  }
  const headers = new Headers(request.headers);
  headers.set("cookie", authCookies.get(env));
  return worker.fetch(new Request(request, { headers }), env, ctx);
}

async function seed(env) {
  return importBook(env, {
    title: "长安夜话",
    author: "林青",
    category: "官场",
    intro: "雨夜长安，官场旧案重开。",
    status: "连载中",
    sourceType: "demo",
    sourceId: "demo-1",
    sourceName: "原创演示",
    license: "原创演示文本",
    chapters: [
      { title: "第一章 夜雨入城", content: "雨从傍晚开始下。\n\n沈照站在茶楼檐下。" },
      { title: "第二章 茶楼旧约", content: "来人摘下斗笠。\n\n桌上放着一枚铜钥匙。" },
    ],
  });
}

const MODERN_TEXT = "他推开门，看见她还坐在沙发上，手机放在茶几边。她抬起头笑了笑，说自己一直在等他回来，问他今天加班到这么晚有没有吃饭。他把外套挂好，坐到她身边，说自己已经在公司吃过了，又问她明天要不要一起去看电影。她想了想，说如果不下雨就去，还说想先去买一杯咖啡。两个人聊了一会儿，他忽然觉得这样的日子其实很好，没有什么大事，就是每天回来能看见她。";
const CLASSICAL_TEXT = "且说那一日，老爷坐在堂上，命小人去请相公。相公闻言，遂起身整衣，曰：吾今往矣。娘子在帘内听得此语，心中暗想：此事若成，妾身亦无怨矣。只见门外有人禀道：大人到了。老爷乃命左右退下，谓相公曰：尔且坐下，待我细细问来。";

test("导入正文 gzip 压缩并可通过 Worker API 阅读", async (t) => {
  const env = tempEnv(t);
  const longChapter = "这是用于验证压缩存储的原创正文。".repeat(500);
  const imported = await importBook(env, {
    title: "压缩测试",
    author: "测试作者",
    category: "都市",
    chapters: [{ title: "第一章", content: longChapter }],
  });
  assert.ok(imported.compressedBytes < imported.rawBytes / 3);

  const coverData = Uint8Array.from({ length: CONTENT_CHUNK_BYTES * 2 + 123 }, (_, i) => i % 251);
  const withCover = await importBook(env, {
    title: "封面分块测试",
    author: "测试作者",
    category: "都市",
    cover: { data: coverData, type: "image/jpeg", name: "cover.jpg" },
    chapters: [{ title: "第一章", content: "原创封面测试正文。".repeat(30) }],
  });
  const chunkRows = (await env.DB.prepare(
    "SELECT MAX(byte_length) AS max_chunk, COUNT(*) AS chunks FROM content_chunks",
  ).all()).results[0];
  assert.ok(chunkRows.max_chunk <= CONTENT_CHUNK_BYTES);
  assert.ok(chunkRows.chunks >= 3);
  assert.ok(inlineSql("INSERT INTO content_chunks VALUES (?)", [new Uint8Array(CONTENT_CHUNK_BYTES)]).length < 100000);
  const storedCover = await fetchAuthed(env, new Request(`https://novel.test/cover/${withCover.bookId}`), env, {});
  assert.equal(storedCover.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await storedCover.arrayBuffer()), coverData);

  const seeded = await seed(env);
  const home = await fetchAuthed(env, new Request("https://novel.test/"), env, {});
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /我的书架/);
  assert.match(html, /继续阅读/);
  assert.match(html, /男频分类/);
  assert.match(html, /都市/);
  assert.match(html, /重生/);
  assert.match(html, /官场/);
  assert.match(html, /言情/);
  assert.doesNotMatch(html, /女频|古代言情|现代言情|青春校园|甜宠|虐恋/);
  assert.doesNotMatch(html, /后台管理|管理员登录|上传小说/);

  const list = await (await fetchAuthed(env, new Request("https://novel.test/api/books?q=长安&category=官场"), env, {})).json();
  assert.equal(list.total, 1);
  assert.equal(list.books[0].sourceName, "原创演示");

  await importBook(env, {
    title: "锦瑟未央",
    author: "沈清辞",
    category: "古代言情",
    chapters: [{ title: "第一章 锦瑟初逢", content: "上元灯会那夜，她遇见了他。".repeat(20) }],
  });
  const listAll = await (await fetchAuthed(env, new Request("https://novel.test/api/books"), env, {})).json();
  assert.deepEqual(listAll.categories, ["都市", "重生", "官场", "言情", "黑道"]);
  assert.deepEqual(listAll.allCategories, ["都市", "重生", "官场", "言情", "黑道"]);
  assert.equal("audience" in listAll, false);
  assert.equal("categoryGroups" in listAll, false);
  assert.ok(listAll.books.every((book) => ["都市", "重生", "官场", "言情", "黑道"].includes(book.category)));
  assert.ok(listAll.books.every((book) => !("audience" in book) && !("audienceLabel" in book)));
  const yanqingList = await (await fetchAuthed(env, new Request("https://novel.test/api/books?category=古代言情"), env, {})).json();
  assert.equal(yanqingList.total, 1);
  assert.equal(yanqingList.books[0].category, "言情");

  const detail = await (await fetchAuthed(env, new Request(`https://novel.test/api/books/${seeded.bookId}`), env, {})).json();
  assert.equal(detail.book.license, "原创演示文本");

  const chapters = await (await fetchAuthed(env, new Request(`https://novel.test/api/books/${seeded.bookId}/chapters`), env, {})).json();
  assert.equal(chapters.chapters.length, 2);

  const chapter = await (await fetchAuthed(env,
    new Request(`https://novel.test/api/books/${seeded.bookId}/chapters/0`),
    { waitUntil() {} },
  )).json();
  assert.match(chapter.chapter.content, /夜雨|雨从傍晚/);
  assert.equal(chapter.next.idx, 1);

  const cover = await fetchAuthed(env, new Request(`https://novel.test/cover/${seeded.bookId}`), env, {});
  assert.match(cover.headers.get("content-type"), /image\/svg\+xml/);

  const health = await (await fetchAuthed(env, new Request("https://novel.test/api/health"), env, {})).json();
  assert.equal(health.ok, true);
  assert.equal(health.books, 4);
  assert.ok(health.storage.bytes > 0);
  assert.ok(health.storage.chunks >= 3);

  assert.equal((await fetchAuthed(env, new Request("https://novel.test/admin"), env, {})).status, 404);
  assert.equal((await fetchAuthed(env, new Request("https://novel.test/api/books", { method: "POST" }), env, {})).status, 405);
});

test("公开书源定时同步去重：Gutenberg + Standard Ebooks + IA", async (t) => {
  const env = tempEnv(t);
  const epub = makeEpub({ title: "Standard Public Book", author: "Classic Author", chapter1: MODERN_TEXT.repeat(3), chapter2: MODERN_TEXT.repeat(3) });
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("gutendex.com/books")) {
      return Response.json({ count: 1, next: null, results: [{
        id: 123, title: "Gutenberg Public Book", authors: [{ name: "Public Author" }],
        summaries: ["Romance"], subjects: ["Romance"], bookshelves: [], languages: ["en"],
        copyright: false, media_type: "Text",
        formats: { "text/plain; charset=utf-8": "https://example.com/gutenberg.txt" },
        download_count: 20000,
      }] });
    }
    if (href.includes("standardebooks.org/feeds")) {
      return new Response(`<feed><entry><id>https://standardebooks.org/ebooks/test</id><title>Standard Public Book</title>
        <author><name>Classic Author</name></author><summary>Public domain.</summary><category>Urban fiction</category><opds:rating average="4.5" count="100"/>
        <link rel="enclosure" type="application/epub+zip" href="https://standardebooks.org/downloads/test.epub"/>
        </entry></feed>`, { headers: { "content-type": "application/atom+xml" } });
    }
    if (href.includes("standardebooks.org/downloads")) {
      assert.match(href, /source=feed/);
      return new Response(epub, { headers: { "content-type": "application/epub+zip" } });
    }
    if (href.includes("archive.org/advancedsearch.php")) {
      return Response.json({ response: { numFound: 1, docs: [{
        identifier: "public-book",
        title: "Archive Public Book",
        creator: "Archive Author",
        rights: "Public Domain",
        subject: ["Political fiction"],
        downloads: 20000,
      }] } });
    }
    if (href.includes("archive.org/metadata/public-book")) {
      return Response.json({
        metadata: { title: "Archive Public Book", creator: "Archive Author", rights: "Public Domain", subject: ["Political fiction"] },
        files: [{ name: "public-book_djvu.txt", size: "2000" }],
      });
    }
    if (href.includes("archive.org/download/public-book")) {
      return new Response(`第一章 公共领域\n${MODERN_TEXT.repeat(3)}`);
    }
    if (href.includes("example.com/gutenberg.txt")) {
      return new Response(`第一章 开始\n${MODERN_TEXT.repeat(3)}`);
    }
    throw new Error(`unexpected fetch ${href}`);
  };

  const sources = [
    { type: "gutenberg", name: "Project Gutenberg", languages: ["en"], limitPerRun: 1 },
    { type: "standard-ebooks", name: "Standard Ebooks", limitPerRun: 1 },
    { type: "internet-archive", name: "Internet Archive", query: "mediatype:texts", limitPerRun: 1 },
  ];
  const first = await syncSources(env, { sources, fetchImpl });
  assert.deepEqual(first.sources.map((s) => s.imported), [1, 1, 1]);
  assert.equal(first.originalSeed.filter((item) => item.status === "imported").length, 5);
  assert.deepEqual(first.sources.map((s) => s.errors), [0, 0, 0]);

  const second = await syncSources(env, { sources, fetchImpl });
  assert.deepEqual(second.sources.map((s) => s.imported), [0, 0, 0]);
  assert.deepEqual(second.sources.map((s) => s.skipped), [1, 1, 1]);

  const rows = (await env.DB.prepare("SELECT title,source_name,license,chapter_count FROM books ORDER BY title").all()).results;
  assert.equal(rows.length, 8); // 3 本公开书源 + 5 本原创种子
  assert.ok(rows.every((row) => row.chapter_count > 0 && row.license));
});

test("同名同作者不同来源不重复导入", async (t) => {
  const env = tempEnv(t);
  const base = {
    title: "同一本书",
    author: "同一作者",
    category: "都市",
    chapters: [{ title: "第一章", content: "原创正文。".repeat(20) }],
  };
  const first = await importBook(env, { ...base, sourceType: "gutenberg", sourceId: "1" });
  const second = await importBook(env, { ...base, sourceType: "internet-archive", sourceId: "abc" });
  assert.equal(first.status, "imported");
  assert.equal(second.status, "skipped");
  assert.equal(second.reason, "duplicate-title-author");
});

test("手动更新按钮与密码保护同步接口", async (t) => {
  const env = tempEnv(t);
  env.BOOK_SOURCES_JSON = "[]";
  const home = await (await fetchAuthed(env, new Request("https://novel.test/"), env, {})).text();
  assert.match(home, /data-manual-sync/);
  assert.match(home, /手动更新/);
  assert.match(home, /id="manualSyncPassword" type="password"/);
  assert.doesNotMatch(home, /后台管理|管理员登录/);

  const post = (password) => fetchAuthed(env, new Request("https://novel.test/api/manual-sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  }), env, {});

  assert.equal((await fetchAuthed(env, new Request("https://novel.test/api/manual-sync"), env, {})).status, 405);
  assert.equal((await post("anything")).status, 503);

  const password = crypto.randomUUID();
  env.MANUAL_SYNC_PASSWORD = password;
  const wrong = await post("wrong-password");
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), { error: "密码不正确" });

  const ok = await post(password);
  assert.equal(ok.status, 200);
  const result = await ok.json();
  assert.equal(result.ok, true);
  assert.equal(result.imported, 0);

  const cooldown = await post(password);
  assert.equal(cooldown.status, 409);
  assert.ok((await cooldown.json()).retryAfterSeconds > 0);
});

test("14 个书源分批轮转且 fetch 不超过子请求预算", async (t) => {
  const env = tempEnv(t);
  const epub = makeEpub();
  let fetchCalls = 0;
  const fetchImpl = async (url) => {
    fetchCalls++;
    assert.ok(fetchCalls <= 18, `fetch budget exceeded: ${fetchCalls}`);
    const href = String(url);
    const feed = href.match(/feed-(\d+)\.xml/);
    if (feed) {
      const n = feed[1];
      return new Response(`<feed><entry><id>https://example.com/book-${n}</id>
        <title>轮转测试书 ${n}</title><author><name>作者 ${n}</name></author>
        <summary>都市故事</summary><category>Urban fiction</category><opds:rating average="4.5" count="100"/>
        <link rel="enclosure" type="application/epub+zip" href="https://example.com/book-${n}.epub"/>
        </entry></feed>`, { headers: { "content-type": "application/atom+xml" } });
    }
    if (/book-\d+\.epub/.test(href)) {
      return new Response(epub, { headers: { "content-type": "application/epub+zip" } });
    }
    throw new Error(`unexpected fetch ${href}`);
  };
  const sources = Array.from({ length: 14 }, (_, i) => ({
    type: "standard-ebooks",
    name: `书源 ${i}`,
    feedUrl: `https://example.com/feed-${i}.xml`,
    limitPerRun: 1,
    category: "都市",
  }));

  const visited = [];
  for (let run = 0; run < 5; run++) {
    fetchCalls = 0;
    const summary = await syncSources(env, { sources, fetchImpl });
    assert.equal(summary.totalSources, 14);
    assert.equal(summary.sourcesPerRun, 3);
    assert.ok(summary.sources.length <= 3);
    assert.ok(summary.fetchCalls <= 18);
    assert.ok(summary.estimatedSubrequests <= 36);
    assert.equal(summary.fetchCalls, fetchCalls);
    visited.push(...summary.sources.map((source) => source.name));
    if (run === 0) {
      assert.deepEqual(summary.sources.map((source) => source.name), ["书源 0", "书源 1", "书源 2"]);
      assert.equal(summary.rotation.nextIndex, 3);
    }
    if (run === 4) {
      assert.deepEqual(summary.sources.map((source) => source.name), ["书源 12", "书源 13", "书源 0"]);
      assert.equal(summary.rotation.nextIndex, 1);
      assert.equal(summary.rotation.cycle, 2);
    }
  }
  assert.deepEqual(visited.slice(0, 14), sources.map((source) => source.name));
  const rotation = (await env.DB.prepare("SELECT * FROM sync_rotation WHERE id=1").all()).results[0];
  assert.equal(rotation.next_index, 1);
  assert.equal(rotation.cycle, 2);
});

test("候选失败也受每源下载尝试上限保护", async (t) => {
  const env = tempEnv(t);
  let fetchCalls = 0;
  const fetchImpl = async (url) => {
    fetchCalls++;
    const href = String(url);
    if (href.includes("feed.xml")) {
      const entries = Array.from({ length: 10 }, (_, i) => `<entry>
        <id>https://example.com/bad-${i}</id><title>坏书 ${i}</title>
        <author><name>作者 ${i}</name></author><category>Urban fiction</category><opds:rating average="4.5" count="100"/>
        <link rel="enclosure" type="application/epub+zip" href="https://example.com/bad-${i}.epub"/>
      </entry>`).join("");
      return new Response(`<feed>${entries}</feed>`);
    }
    return new Response("not an epub", { headers: { "content-type": "application/epub+zip" } });
  };
  const sources = Array.from({ length: 3 }, (_, i) => ({
    type: "standard-ebooks",
    name: `坏源 ${i}`,
    feedUrl: `https://example.com/${i}/feed.xml`,
    category: "都市",
  }));
  const summary = await syncSources(env, { sources, fetchImpl });
  assert.deepEqual(summary.sources.map((source) => source.downloadAttempts), [2, 2, 2]);
  assert.ok(summary.sources.every((source) => source.errors + source.skipped === 2));
  assert.equal(summary.fetchCalls, 9); // 每源 1 次列表 + 最多 2 次下载
  assert.equal(fetchCalls, 9);
});

test("繁体书导入统一转简体，存量繁体书同步时迁移", async (t) => {
  const env = tempEnv(t);
  const imported = await importBook(env, {
    title: "駱駝祥子",
    author: "老舍",
    category: "都市",
    intro: "寫北平車夫的生活，頭髮乾淨，麵條裡面。",
    sourceType: "wikisource",
    sourceId: "zh:駱駝祥子",
    sourceName: "中文維基文庫",
    license: "公共領域",
    chapters: [{ title: "第一章 發展經濟", content: "他來到臺灣以後，頭髮乾淨，麵條裡面放了雞蛋。他每天早上起來拉車，晚上回到院子裡，看見大家都已經睡了，心裡想著明天還要繼續努力。他的車是新的，他的鞋也是新的。".repeat(10) }],
  }, { requireModernVernacular: true });
  assert.equal(imported.title, "骆驼祥子");
  const detail = await (await fetchAuthed(env, new Request(`https://novel.test/api/books/${imported.bookId}`), env, {})).json();
  assert.equal(detail.book.author, "老舍");
  assert.match(detail.book.intro, /写北平车夫的生活，头发干净，面条里面/);
  assert.doesNotMatch(JSON.stringify(detail.book), /駱駝|頭髮|乾淨|麵條|裡面|維基|領域/);
  const chapter = await (await fetchAuthed(env,
    new Request(`https://novel.test/api/books/${imported.bookId}/chapters/0`), { waitUntil() {} },
  )).json();
  assert.match(chapter.chapter.title, /发展经济/);
  assert.match(chapter.chapter.content, /他来到台湾以后，头发干净，面条里面放了鸡蛋/);
  assert.doesNotMatch(chapter.chapter.content, /來到|臺灣|頭髮|乾淨|麵條|裡面/);

  // 模拟线上旧版已导入的繁体书：simplified_at 为空，下一次同步先迁移。
  const legacy = await importBook(env, {
    title: "傷逝",
    author: "魯迅",
    category: "言情",
    intro: "寫涓生與子君的愛情。",
    sourceType: "wikisource",
    sourceId: "zh:傷逝",
    chapters: [{ title: "第一章", content: "如果我能夠，我要寫下我的悔恨和悲哀，為子君，為自己。她站在窗前看著我，頭髮乾淨，眼睛裡面有淚。我們曾經以為只要相愛就能夠走下去，可是後來才知道，生活裡面還有許多事情，不是我們想像的那樣簡單。".repeat(6) }],
  }, { convertSimplified: false });
  const summary = await syncSources(env, { sources: [], fetchImpl: async () => { throw new Error("不应 fetch"); } });
  assert.equal(summary.existingConversion.status, "converted");
  assert.equal(summary.existingConversion.title, "伤逝");
  const legacyDetail = await (await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).json();
  assert.equal(legacyDetail.book.title, "伤逝");
  assert.equal(legacyDetail.book.author, "鲁迅");
  const legacyChapter = await (await fetchAuthed(env,
    new Request(`https://novel.test/api/books/${legacy.bookId}/chapters/0`), { waitUntil() {} },
  )).json();
  assert.match(legacyChapter.chapter.content, /如果我能够，我要写下我的悔恨和悲哀/);
  assert.doesNotMatch(legacyChapter.chapter.content, /能夠|寫下|頭髮|乾淨|裡面/);
});

test("全站访问密码门保护页面和 API，手动更新密码独立", async (t) => {
  const env = tempEnv(t);
  env.MANUAL_SYNC_PASSWORD = "manual-test-password";
  const page = await worker.fetch(new Request("https://novel.test/"), env, {});
  assert.equal(page.status, 200);
  const loginHtml = await page.text();
  assert.match(loginHtml, /访问密码/);
  assert.doesNotMatch(loginHtml, /热门推荐|data-manual-sync/);
  assert.equal((await worker.fetch(new Request("https://novel.test/api/books"), env, {})).status, 401);
  assert.equal((await worker.fetch(new Request("https://novel.test/api/health"), env, {})).status, 401);
  assert.equal((await worker.fetch(new Request("https://novel.test/cover/x"), env, {})).status, 401);
  assert.equal((await worker.fetch(new Request("https://novel.test/api/manual-sync", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: env.MANUAL_SYNC_PASSWORD }),
  }), env, {})).status, 401);

  const wrong = await worker.fetch(new Request("https://novel.test/api/site-login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "wrong-password" }),
  }), env, {});
  assert.equal(wrong.status, 401);

  const login = await worker.fetch(new Request("https://novel.test/api/site-login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: env.SITE_PASSWORD }),
  }), env, {});
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Max-Age=604800/);
  const authed = await worker.fetch(new Request("https://novel.test/api/books", {
    headers: { cookie: cookie.split(";")[0] },
  }), env, {});
  assert.equal(authed.status, 200);

  // 哥哥指定 6 位数字密码：允许至少 6 位，防暴力锁定规则不变。
  env.SITE_PASSWORD = "123456";
  const sixDigitLogin = await worker.fetch(new Request("https://novel.test/api/site-login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "123456" }),
  }), env, {});
  assert.equal(sixDigitLogin.status, 200);
  env.SITE_PASSWORD = "12345";
  const tooShort = await worker.fetch(new Request("https://novel.test/api/site-login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "12345" }),
  }), env, {});
  assert.equal(tooShort.status, 503);
});

test("高分/高热度门槛与现代白话精选", async (t) => {
  const { assessQuality } = await import("../src/quality.js");
  const { DEFAULT_SOURCES } = await import("../src/sources.js");
  assert.equal(assessQuality({ rating: 4.0, ratingCount: 50 }).ok, true);
  assert.equal(assessQuality({ rating: 3.9, ratingCount: 1000 }).ok, false);
  assert.equal(assessQuality({ rating: 4.8, ratingCount: 10 }).ok, false);
  assert.equal(assessQuality({ popularity: 10000, qualitySource: "下载量" }).ok, true);
  assert.equal(assessQuality({ popularity: 9999, qualitySource: "下载量" }).ok, false);
  assert.equal(assessQuality({ popularity: 1000, qualitySource: "收藏量" }).ok, true);
  assert.equal(assessQuality({}).ok, false);
  assert.equal(assessQuality({ curatedClassic: true }).ok, true);
  const works = DEFAULT_SOURCES[0].works.map((work) => work.displayTitle);
  for (const title of ["骆驼祥子", "四世同堂", "阿Q正传", "伤逝", "沉沦"]) {
    assert.ok(works.includes(title), title);
  }
  for (const title of ["金瓶梅", "肉蒲团", "弁而钗", "宜春香质", "灯草和尚", "姑妄言", "隔帘花影", "续金瓶梅", "红楼梦", "官场现形记"]) {
    assert.equal(works.includes(title), false, title);
  }
  assert.ok(DEFAULT_SOURCES.every((source) => source.type !== "standard-ebooks" && source.type !== "unglue" && source.type !== "open-library"));
});

test("加入书架的书受保护：低分下架、繁转简失败和更新都不删除，移出后才清理", async (t) => {
  const env = tempEnv(t);
  const home = await (await fetchAuthed(env, new Request("https://novel.test/"), env, {})).text();
  assert.match(home, /\/api\/shelf-protection/);
  assert.match(home, /reportExistingShelfProtection/);
  assert.match(home, /更新时不会删除/);

  const legacy = await importBook(env, {
    title: "乾坤旧书",
    author: "旧作者",
    category: "都市",
    intro: "旧版繁体存量书。",
    sourceType: "wikisource",
    sourceId: "zh:乾坤舊書",
    sourceName: "中文维基文库",
    chapters: [{ title: "第一章", content: "乾坤".repeat(40) }],
  }, { convertSimplified: false });

  // 模拟低分过滤已下架；加入书架上报后恢复可读，且只存 ID+计数。
  await env.DB.prepare("UPDATE books SET published=0, rating=2.0, rating_count=100 WHERE id=?")
    .bind(legacy.bookId).run();
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).status, 404);

  const protect = (action) => fetchAuthed(env, new Request("https://novel.test/api/shelf-protection", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, bookIds: [legacy.bookId] }),
  }), env, {});
  const protectedResult = await (await protect("protect")).json();
  assert.equal(protectedResult.counts[legacy.bookId], 1);
  const protectionRow = (await env.DB.prepare(
    "SELECT * FROM book_shelf_protection WHERE book_id=?",
  ).bind(legacy.bookId).all()).results[0];
  assert.deepEqual(Object.keys(protectionRow).sort(), ["book_id", "protect_count", "updated_at"]);
  const detail = await (await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).json();
  assert.equal(detail.book.shelfProtected, true);

  // 更新试图下架并改到五类之外：受保护书仍发布、保留原分类和正文。
  const updated = await importBook(env, {
    id: legacy.bookId,
    title: "乾坤旧书",
    author: "旧作者",
    category: "玄幻",
    published: false,
    sourceType: "wikisource",
    sourceId: "zh:乾坤舊書",
    chapters: [{ title: "第一章", content: "这是更新后的简体正文，继续保留在书架里。".repeat(10) }],
  }, { force: true });
  assert.equal(updated.status, "updated");
  let row = (await env.DB.prepare("SELECT published,category,simplified_at FROM books WHERE id=?")
    .bind(legacy.bookId).all()).results[0];
  assert.equal(row.published, 1);
  assert.equal(row.category, "都市");

  // 再模拟繁转简失败的存量状态：同步不得删除，只记录失败并保留。
  await env.DB.prepare("UPDATE books SET simplified_at=NULL, simplified_failed_at=NULL WHERE id=?")
    .bind(legacy.bookId).run();
  // 把正文换回无法可靠转换的存量内容（直接改章节包走 importBook 会被保护逻辑跳过，
  // 这里用 convertSimplified:false 模拟旧数据已在库中）。
  await importBook(env, {
    id: legacy.bookId,
    title: "乾坤旧书",
    author: "旧作者",
    category: "都市",
    sourceType: "wikisource",
    sourceId: "zh:乾坤舊書",
    chapters: [{ title: "第一章", content: "乾坤".repeat(40) }],
  }, { force: true, convertSimplified: false });
  const kept = await syncSources(env, { sources: [], fetchImpl: async () => { throw new Error("不应 fetch"); } });
  assert.equal(kept.existingConversion.status, "protected-kept");
  row = (await env.DB.prepare("SELECT published,simplified_failed_at FROM books WHERE id=?")
    .bind(legacy.bookId).all()).results[0];
  assert.equal(row.published, 1);
  assert.ok(row.simplified_failed_at);
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).status, 200);

  // 两个书架计数：移出一个仍保护，清零后才允许同步清理。
  await protect("protect");
  await protect("unprotect");
  const stillKept = await syncSources(env, { sources: [], fetchImpl: async () => { throw new Error("不应 fetch"); } });
  assert.equal(stillKept.existingConversion, null); // 失败已记录，不重复卡同步
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).status, 200);

  const unprotected = await (await protect("unprotect")).json();
  assert.equal(unprotected.counts[legacy.bookId], 0);
  const cleaned = await syncSources(env, { sources: [], fetchImpl: async () => { throw new Error("不应 fetch"); } });
  assert.equal(cleaned.existingConversion.status, "deleted");
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${legacy.bookId}`), env, {})).status, 404);
});


test("现代白话检测拒绝古文、半文半白和英文", async () => {
  const { assessModernVernacular } = await import("../src/vernacular.js");
  assert.equal(assessModernVernacular(MODERN_TEXT.repeat(8)).ok, true);
  assert.equal(assessModernVernacular(CLASSICAL_TEXT.repeat(8)).ok, false);
  const semi = "话说那日，贾老爷坐在堂上，命小人去请王相公。相公进来，作了一个揖，说道：大人今日叫我来，不知有什么吩咐？老爷笑道：你且坐下，我有一件事要和你商量。太太在后面听见，便叫丫头出来倒茶。相公接过茶来，慢慢地喝着，心里想道：这件事若办成了，我也算对得起老爷了。".repeat(8);
  assert.equal(assessModernVernacular(semi).ok, false);
  assert.equal(assessModernVernacular("This is a modern English novel. ".repeat(100)).ok, false);
});

test("同步清理存量古文书，受书架保护的保留", async (t) => {
  const env = tempEnv(t);
  const classical = await importBook(env, {
    title: "旧古文书",
    author: "旧作者",
    category: "言情",
    sourceType: "wikisource",
    sourceId: "zh:旧古文书",
    chapters: [{ title: "第一回", content: CLASSICAL_TEXT.repeat(8) }],
  }, { convertSimplified: false });
  const protectedBook = await importBook(env, {
    title: "受保护古文书",
    author: "旧作者",
    category: "言情",
    sourceType: "wikisource",
    sourceId: "zh:受保护古文书",
    chapters: [{ title: "第一回", content: CLASSICAL_TEXT.repeat(8) }],
  }, { convertSimplified: false });
  await env.DB.prepare(`INSERT INTO book_shelf_protection (book_id, protect_count, updated_at)
    VALUES (?, 1, ?)`).bind(protectedBook.bookId, new Date().toISOString()).run();

  const summary = await syncSources(env, { sources: [], fetchImpl: async () => { throw new Error("不应 fetch"); } });
  assert.ok(summary.existingCleanup.some((item) => item.bookId === classical.bookId && item.status === "deleted"));
  assert.ok(summary.existingCleanup.some((item) => item.bookId === protectedBook.bookId && item.status === "protected-kept"));
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${classical.bookId}`), env, {})).status, 404);
  assert.equal((await fetchAuthed(env, new Request(`https://novel.test/api/books/${protectedBook.bookId}`), env, {})).status, 200);
});

test("原创小说五类各至少一本且每本至少20章", async () => {
  const { default: originalBooks } = await import("../src/original-books.json", { with: { type: "json" } });
  const { assessModernVernacular } = await import("../src/vernacular.js");
  assert.deepEqual([...new Set(originalBooks.map((book) => book.category))].sort(),
    ["官场", "都市", "言情", "重生", "黑道"].sort());
  for (const book of originalBooks) {
    assert.ok(book.chapters.length >= 20, book.title);
    assert.equal(book.author, "林小满");
    assert.equal(book.license, "原创");
    assert.equal(assessModernVernacular(book).ok, true, book.title);
  }
});
