#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseLocalBook } from "./books.mjs";
import { assessModernVernacular } from "../src/vernacular.js";
import { CATEGORIES } from "../src/categories.js";

const ROOT = resolve(import.meta.dirname, "..");
const dir = join(ROOT, "examples/original");
if (!existsSync(dir)) throw new Error("缺少 examples/original 原创小说目录");

const files = readdirSync(dir).filter((name) => name.endsWith(".txt")).sort();
const books = [];
for (const file of files) {
  const book = await parseLocalBook(join(dir, file), { explicitChapters: true });
  if (!book.title || !book.author || !book.category || !book.intro) {
    throw new Error(`${file} 缺少书名/作者/分类/简介注释`);
  }
  if (!CATEGORIES.includes(book.category)) throw new Error(`${file} 分类无效：${book.category}`);
  if (book.chapters.length < 20) throw new Error(`${file} 只有 ${book.chapters.length} 章，至少需要 20 章`);
  const assessment = assessModernVernacular(book);
  if (!assessment.ok) throw new Error(`${file} 不是现代白话简体：${assessment.reason} ${JSON.stringify(assessment.metrics)}`);
  const imageDir = join(dir, "images");
  const chaptersWithImages = book.chapters.map((chapter, index) => {
    const stem = file.replace(/\.txt$/, "");
    const imageName = `${stem}-${String(index + 1).padStart(2, "0")}.jpg`;
    const imagePath = join(imageDir, imageName);
    if (!existsSync(imagePath)) return chapter;
    const data = readFileSync(imagePath);
    return { ...chapter, image: { type: "image/jpeg", name: imageName, data: data.toString("base64") } };
  });
  books.push({
    title: book.title,
    author: book.author,
    category: book.category,
    intro: book.intro,
    status: book.status || "已完结",
    sourceType: "original",
    sourceId: file.replace(/\.txt$/, ""),
    sourceName: "原创小说",
    license: "原创",
    qualitySource: "原创",
    qualityLabel: "原创小说",
    chapters: chaptersWithImages,
  });
}

const categories = new Set(books.map((book) => book.category));
for (const category of CATEGORIES) {
  if (!categories.has(category)) throw new Error(`原创小说缺少分类：${category}`);
}

const output = join(ROOT, "src/original-books.json");
writeFileSync(output, `${JSON.stringify(books)}\n`);
console.log(`已生成 ${output}：${books.length} 本，${books.reduce((sum, book) => sum + book.chapters.length, 0)} 章`);
for (const book of books) console.log(`${book.category}《${book.title}》${book.author} ${book.chapters.length}章`);
