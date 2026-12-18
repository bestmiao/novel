import assert from "node:assert/strict";
import test from "node:test";
import { ALL_CATEGORIES, CATEGORIES, normalizeCategory, resolveCategory } from "../src/categories.js";
import { downloadCandidate } from "../src/sources.js";
import { parseLocalBook } from "../scripts/books.mjs";

test("站内严格只有男频五类", () => {
  assert.deepEqual(CATEGORIES, ["都市", "重生", "官场", "言情", "黑道"]);
  assert.deepEqual(ALL_CATEGORIES, ["都市", "重生", "官场", "言情", "黑道"]);
});

test("旧女频主题归入五类，不再生成女生分类", () => {
  assert.equal(normalizeCategory("古言"), "言情");
  assert.equal(normalizeCategory("古代言情"), "言情");
  assert.equal(normalizeCategory("现代言情"), "言情");
  assert.equal(normalizeCategory("Historical Romance"), "言情");
  assert.equal(normalizeCategory("青春校园"), "言情");
  assert.equal(normalizeCategory("甜宠"), "言情");
  assert.equal(normalizeCategory("虐恋"), "言情");
  assert.equal(normalizeCategory("穿越"), "重生");
  assert.equal(normalizeCategory("职场"), "都市");
  assert.equal(normalizeCategory("家庭"), "都市");
  assert.equal(normalizeCategory("仕途小说"), "官场");
  assert.equal(normalizeCategory("情欲"), "言情");
  assert.equal(normalizeCategory("Erotic Fiction"), "言情");
  assert.equal(normalizeCategory("黑道小说"), "黑道");
  assert.equal(normalizeCategory("黑帮"), "黑道");
  assert.equal(normalizeCategory("江湖"), "黑道");
  assert.equal(normalizeCategory("Mafia"), "黑道");
  assert.equal(normalizeCategory("Gangster fiction"), "黑道");
  assert.equal(normalizeCategory("Science Fiction"), "其他");
  assert.equal(normalizeCategory("玄幻"), "其他");
  assert.equal(normalizeCategory("Mystery"), "其他");
  assert.equal(resolveCategory({ category: "经典", subjects: ["Romance", "Love stories"] }), "言情");
  assert.equal(resolveCategory({ category: "都市" }), "都市");
  assert.equal(resolveCategory({ category: "重生" }), "重生");
  assert.equal(resolveCategory({ category: "官场" }), "官场");
  assert.equal(resolveCategory({ category: "情欲" }), "言情");
  assert.equal(resolveCategory({ category: "黑道" }), "黑道");
  assert.equal(resolveCategory({ subjects: ["Organized crime"] }), "黑道");
  assert.equal(resolveCategory({ category: "玄幻" }), "其他");
  assert.equal(resolveCategory({ category: "历史", subjects: ["官场"] }), "官场");
});

test("公开书源下载后旧女频主题归入言情", async () => {
  const candidate = {
    sourceType: "gutenberg",
    sourceId: "romance-1",
    sourceName: "Project Gutenberg",
    sourceUrl: "https://example.com/book",
    license: "Public domain",
    title: "A Romance",
    author: "Author",
    category: "其他",
    subjects: ["Historical romance"],
    intro: "",
    coverUrl: "",
    downloadUrl: "https://example.com/romance.txt",
    format: "txt",
  };
  const fetchImpl = async () => new Response(`Chapter 1\n${"Public domain romance text. ".repeat(30)}`);
  const book = await downloadCandidate(candidate, { type: "gutenberg", category: "其他" }, fetchImpl);
  assert.equal(book.category, "言情");
  assert.equal("audience" in book, false);
});

test("演示短篇只用五类分类", async () => {
  const book = await parseLocalBook("examples/demo/ren-jian-yan-huo.txt", {
    title: "人间烟火",
    author: "苏晚",
    category: "言情",
  });
  assert.equal(book.category, "言情");
  assert.equal("audience" in book, false);
  assert.ok(book.chapters.length >= 1);
});
