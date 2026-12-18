import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseEpub, splitChapters, stripGutenberg } from "../src/text.js";
import { downloadCandidate, listCandidates, parseFeedEntries, parseSourcesConfig } from "../src/sources.js";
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
  assert.equal(parseSourcesConfig("")[0].type, "gutenberg");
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

test("Gutenberg 只列 copyright=false 并下载纯文本", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("gutendex.com")) {
      return Response.json({
        next: null,
        results: [
          { id: 1, title: "Public Book", copyright: false, authors: [{ name: "Author" }], subjects: ["Romance"], formats: { "text/plain; charset=utf-8": "https://example.com/1.txt", "image/jpeg": "https://example.com/1.jpg" } },
          { id: 2, title: "Copyrighted", copyright: true, authors: [], formats: { "text/plain": "https://example.com/2.txt" } },
        ],
      });
    }
    return new Response(`*** START OF THIS PROJECT GUTENBERG EBOOK X ***\nChapter 1 Start\n${"Public domain text. ".repeat(30)}`);
  };
  const source = { type: "gutenberg", languages: ["en"], limitPerRun: 1 };
  const { candidates } = await listCandidates(source, "1", fetchImpl);
  assert.equal(candidates.length, 1);
  const book = await downloadCandidate(candidates[0], source, fetchImpl);
  assert.equal(book.chapters.length, 1);
  assert.match(book.license, /Public domain/);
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
