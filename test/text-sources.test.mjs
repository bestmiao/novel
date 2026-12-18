import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseEpub, splitChapters, stripGutenberg } from "../src/text.js";
import { cleanWikitext, downloadCandidate, listCandidates, parseFeedEntries, parseSourcesConfig } from "../src/sources.js";
import { parseLocalBook } from "../scripts/books.mjs";

import { makeEpub } from "./helpers.mjs";
test("TXT 自动识别章节并去掉 Gutenberg 头尾", () => {
  const text = `header\n*** START OF THIS PROJECT GUTENBERG EBOOK TEST ***\n第一章 开始\n${"正文内容。".repeat(30)}\n\n第二章 继续\n${"更多正文。".repeat(30)}\n*** END OF THIS PROJECT GUTENBERG EBOOK TEST ***\nfooter`;
  const chapters = splitChapters(stripGutenberg(text));
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].title, "第一章 开始");
  assert.doesNotMatch(chapters[1].content, /footer/);
});

test("EPUB 解析元数据、封面和章节", async () => {
  const parsed = await parseEpub(makeEpub());
  assert.equal(parsed.title, "测试小说");
  assert.equal(parsed.author, "测试作者");
  assert.equal(parsed.chapters.length, 2);
  assert.equal(parsed.cover.type, "image/jpeg");
});

test("本地脚本解析 TXT/EPUB", async () => {
  const dir = mkdtempSync(join(tmpdir(), "novel-test-"));
  try {
    const txt = join(dir, "book.txt");
    writeFileSync(txt, `第一章 开始\n${"正文。".repeat(50)}\n第二章 继续\n${"正文。".repeat(50)}`);
    assert.equal((await parseLocalBook(txt, { title: "本地书", category: "都市" })).chapters.length, 2);
    const epub = join(dir, "book.epub");
    writeFileSync(epub, makeEpub());
    assert.equal((await parseLocalBook(epub, { category: "都市" })).title, "测试小说");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("书源配置只允许公开/授权类型", () => {
  const defaults = parseSourcesConfig("");
  assert.equal(defaults[0].type, "wikisource");
  assert.ok(defaults.some((source) => source.type === "unglue"));
  assert.ok(defaults.some((source) => source.type === "open-library"));
  assert.ok(defaults.length >= 12);
  assert.throws(() => parseSourcesConfig('[{"type":"pirate-site"}]'), /只允许公开\/授权来源/);
});

test("OPDS/Atom feed 识别 EPUB acquisition 与封面", () => {
  const entries = parseFeedEntries(`<feed><entry><id>urn:book:1</id><title>公开小说</title>
    <author><name>作者</name></author><summary>简介</summary>
    <link rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip" href="/book.epub"/>
    <link rel="http://opds-spec.org/image/thumbnail" type="image/jpeg" href="/cover.jpg"/>
    </entry></feed>`, "https://example.com/catalog.opds");
  assert.equal(entries[0].title, "公开小说");
  assert.equal(entries[0].links[0].href, "https://example.com/book.epub");
  assert.equal(entries[0].coverUrl, "https://example.com/cover.jpg");
});

test("Gutenberg OPDS 只导入明确 Public domain 全文", async () => {
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("/ebooks/search.opds/")) {
      return new Response(`<feed><entry><id>https://www.gutenberg.org/ebooks/123.opds</id>
        <title>Public Romance</title><content type="text">Public Author</content>
        <link rel="subsection" type="application/atom+xml;profile=opds-catalog" href="/ebooks/123.opds"/></entry></feed>`);
    }
    if (href.endsWith("/ebooks/123.opds")) {
      return new Response(`<feed><entry><id>urn:gutenberg:123:1</id><title>Public Romance</title>
        <author><name>Public Author</name></author><rights>Public domain in the USA.</rights>
        <category term="Romance fiction"/>
        <link rel="http://opds-spec.org/acquisition" type="text/plain; charset=utf-8" href="https://example.com/123.txt"/>
        </entry></feed>`);
    }
    return new Response(`*** START OF THIS PROJECT GUTENBERG EBOOK X ***\nChapter 1 Start\n${"Public domain text. ".repeat(30)}`);
  };
  const source = { type: "gutenberg", languages: ["en"], topic: "romance", category: "言情", limitPerRun: 1 };
  const { candidates } = await listCandidates(source, "1", fetchImpl);
  assert.equal(candidates.length, 1);
  const book = await downloadCandidate(candidates[0], source, fetchImpl);
  assert.equal(book.chapters.length, 1);
  assert.equal(book.category, "言情");
  assert.match(book.license, /Public domain/);
});

test("中文维基文库按子页批量导入并清理 wikitext", async () => {
  assert.deepEqual(cleanWikitext("{{Novel|[[../]]|第一回 测试||02|回}}{{gap}}正文[[链接|文字]]"), {
    title: "第一回 测试",
    text: "正文文字",
  });
  const fetchImpl = async (url) => {
    const href = decodeURIComponent(String(url));
    if (href.includes("list=allpages")) {
      return Response.json({ query: { allpages: [{ title: "官場現形記/02" }, { title: "官場現形記/01" }] } });
    }
    return Response.json({ query: { pages: [
      { title: "官場現形記/01", revisions: [{ slots: { main: { content: `{{Novel|[[../]]|第一回 测试||02|回}}{{gap}}${"官场正文。".repeat(30)}` } } }] },
      { title: "官場現形記/02", revisions: [{ slots: { main: { content: `{{Novel|[[../]]|第二回 测试|01||回}}{{gap}}${"继续正文。".repeat(30)}` } } }] },
    ] } });
  };
  const source = {
    type: "wikisource",
    name: "中文维基文库",
    language: "zh",
    works: [{ title: "官場現形記", displayTitle: "官场现形记", author: "李宝嘉", category: "官场" }],
  };
  const { candidates } = await listCandidates(source, "0", fetchImpl);
  const book = await downloadCandidate(candidates[0], source, fetchImpl);
  assert.equal(book.title, "官场现形记");
  assert.equal(book.category, "官场");
  assert.deepEqual(book.chapters.map((chapter) => chapter.title), ["第一回 测试", "第二回 测试"]);
});

test("Unglue.it 只接受明确 PD/CC 的 open-access EPUB", async () => {
  const epub = makeEpub();
  const fetchImpl = async (url) => {
    if (String(url).includes("unglue.it/api/opds")) {
      return new Response(`<feed>
        <entry><id>https://unglue.it/api/id/work/1/</id><title>Unknown Rights</title>
          <link rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip" href="https://unglue.it/download_ebook/1/"/></entry>
        <entry><id>https://unglue.it/api/id/work/2/</id><title>Public Romance</title>
          <author><name>Author</name></author><category term="Romance"/>
          <link dcterms:rights="PD-US" rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip" href="https://unglue.it/download_ebook/2/"/></entry>
      </feed>`);
    }
    return new Response(epub, { headers: { "content-type": "application/epub+zip" } });
  };
  const source = { type: "unglue", name: "Unglue.it 言情", feedUrl: "https://unglue.it/api/opds/all/kw.Romance/", category: "言情" };
  const { candidates } = await listCandidates(source, "0", fetchImpl);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].license, "PD-US");
  assert.equal((await downloadCandidate(candidates[0], source, fetchImpl)).category, "言情");
});

test("Open Library 只选 open-access 版本并核对 IA 授权", async () => {
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("openlibrary.org/opds/search")) {
      return Response.json({
        metadata: { numberOfItems: 1 },
        publications: [{
          metadata: { title: "Mafia Story", author: [{ name: "Author" }], subject: [{ name: "Mafia" }] },
          links: [
            { href: "https://archive.org/services/loans/loan/?identifier=borrow-only", properties: { authenticate: {}, edition: { distributor: "Internet Archive", offer: { rel: "http://opds-spec.org/acquisition/borrow" } } } },
            { href: "https://archive.org/services/loans/loan/?identifier=public-mafia", properties: { edition: { key: "OL1M", distributor: "Internet Archive", offer: { rel: "http://opds-spec.org/acquisition/open-access" } } } },
          ],
        }],
      });
    }
    if (href.includes("archive.org/metadata/public-mafia")) {
      return Response.json({
        metadata: { title: "Mafia Story", creator: "Author", rights: "Public Domain", subject: ["Mafia"] },
        files: [{ name: "public-mafia_djvu.txt", size: "2000" }],
      });
    }
    return new Response(`Chapter 1\n${"Mafia public domain text. ".repeat(30)}`);
  };
  const source = { type: "open-library", name: "Open Library 黑道", query: "mafia fiction", category: "黑道" };
  const { candidates } = await listCandidates(source, "1", fetchImpl);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].sourceId, "public-mafia");
  assert.equal((await downloadCandidate(candidates[0], source, fetchImpl)).category, "黑道");
});

test("Internet Archive 无明确授权时跳过", async () => {
  const candidate = {
    sourceType: "internet-archive", sourceId: "unknown", sourceName: "Internet Archive",
    sourceUrl: "https://archive.org/details/unknown", title: "Unknown", author: "",
    category: "其他", intro: "", coverUrl: "", downloadUrl: "https://archive.org/metadata/unknown", format: "ia-metadata",
  };
  const fetchImpl = async () => Response.json({ metadata: { title: "Unknown" }, files: [{ name: "unknown_djvu.txt", size: "1000" }] });
  await assert.rejects(() => downloadCandidate(candidate, { type: "internet-archive" }, fetchImpl), /未明确标注/);
});

test("Cron 为北京时间每天凌晨 01:00", () => {
  const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(wrangler, /"crons": \["0 17 \* \* \*"\]/);
});
