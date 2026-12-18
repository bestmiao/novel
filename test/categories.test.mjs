import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_CATEGORIES,
  CATEGORY_GROUPS,
  categoriesForAudience,
  normalizeCategory,
  resolveCategoryAndAudience,
} from "../src/categories.js";
import { downloadCandidate } from "../src/sources.js";
import { parseLocalBook } from "../scripts/books.mjs";

test("男频严格四类，女频分类不改", () => {
  assert.deepEqual(CATEGORY_GROUPS.male, ["都市", "重生", "官场", "情欲类"]);
  assert.deepEqual(categoriesForAudience("male"), ["都市", "重生", "官场", "情欲类"]);
  for (const category of ["言情", "古代言情", "现代言情", "青春校园", "职场", "家庭", "穿越", "重生", "甜宠", "虐恋"]) {
    assert.ok(CATEGORY_GROUPS.female.includes(category), category);
    assert.ok(ALL_CATEGORIES.includes(category), category);
  }
  assert.ok(categoriesForAudience("female").includes("古代言情"));
  for (const category of ["玄幻", "仙侠", "科幻", "历史", "军事", "游戏", "悬疑", "灵异", "武侠", "奇幻", "经典", "其他"]) {
    assert.ok(!categoriesForAudience("male").includes(category), category);
  }
});

test("分类别名与公开书源英文主题映射", () => {
  assert.equal(normalizeCategory("古言"), "古代言情");
  assert.equal(normalizeCategory("Historical Romance"), "古代言情");
  assert.equal(normalizeCategory("Science Fiction"), "其他");
  assert.equal(normalizeCategory("玄幻"), "其他");
  assert.equal(normalizeCategory("仕途小说"), "官场");
  assert.equal(normalizeCategory("情欲"), "情欲类");
  assert.equal(normalizeCategory("Erotic Fiction"), "情欲类");
  assert.equal(normalizeCategory("Mystery"), "悬疑");
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "经典", subjects: ["Romance", "Love stories"] }),
    { category: "言情", audience: "female" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "都市", audience: "女频" }),
    { category: "都市", audience: "female" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "重生", audience: "男频" }),
    { category: "重生", audience: "male" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "官场" }),
    { category: "官场", audience: "male" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "情欲" }),
    { category: "情欲类", audience: "male" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "玄幻", audience: "男频" }),
    { category: "其他", audience: "general" },
  );
  assert.deepEqual(
    resolveCategoryAndAudience({ category: "历史", audience: "男频", subjects: ["官场"] }),
    { category: "官场", audience: "male" },
  );
});

test("公开书源下载后按主题归入女频", async () => {
  const candidate = {
    sourceType: "gutenberg",
    sourceId: "romance-1",
    sourceName: "Project Gutenberg",
    sourceUrl: "https://example.com/book",
    license: "Public domain",
    title: "A Romance",
    author: "Author",
    category: "经典",
    audience: "general",
    subjects: ["Historical romance"],
    intro: "",
    coverUrl: "",
    downloadUrl: "https://example.com/romance.txt",
    format: "txt",
  };
  const fetchImpl = async () => new Response(`Chapter 1\n${"Public domain romance text. ".repeat(30)}`);
  const book = await downloadCandidate(candidate, { type: "gutenberg", category: "经典", audience: "general" }, fetchImpl);
  assert.equal(book.category, "古代言情");
  assert.equal(book.audience, "female");
});

test("女频演示短篇可解析并带女频分类", async () => {
  const book = await parseLocalBook("examples/demo/jin-se-wei-yang.txt", {
    title: "锦瑟未央",
    author: "沈清辞",
    category: "古代言情",
    audience: "female",
  });
  assert.equal(book.category, "古代言情");
  assert.equal(book.audience, "female");
  assert.equal(book.chapters.length, 3);
});
