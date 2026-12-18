# novel

Cloudflare Workers + D1 小说阅读站（D1-only）。**只有读者端，没有后台管理页面、管理员登录或网页上传。**

- 首页书架、搜索、继续阅读、热门推荐
- 首页分「全部 / 男频 / 女频」，分类完整展示：
  - 男频：都市、重生、官场、言情
  - 女频：言情、古代言情、现代言情、青春校园、职场、家庭、穿越、重生、甜宠、虐恋、都市、历史、悬疑、灵异、奇幻
  - 通用：经典、其他（女频筛选时会显示；男频严格只显示上面四类）
- 小说详情、来源/授权标注、章节目录
- 阅读页：字号、夜间模式、本章进度、上一章/下一章
- 本地书架与阅读进度保存在浏览器 `localStorage`
- 本地脚本导入 TXT/EPUB，自动识别章节
- 元数据、章节索引、gzip 章节包和封面全部存 D1；正文/封面拆成 32KiB BLOB 分块
- 公开书源每天由 Worker Cron 自动同步、去重、压缩存储
- 只接 Project Gutenberg、Standard Ebooks、Internet Archive 公共领域，以及配置的公开/授权 OPDS/RSS；不抓盗版小说站
- 内置演示数据均为原创短篇

## 架构

```text
读者浏览器
  └─ Cloudflare Worker（页面 + 只读 API + Cron）
       └─ D1 novel-db：小说元数据、章节索引、同步状态、gzip 章节包与封面分块

本地电脑
  ├─ scripts/books.mjs：导入/更新/发布/下架/删除 TXT、EPUB
  └─ scripts/sync-sources.mjs：手动同步公开书源
```

正文每 50 章或约 768K 字符打成一个 JSON 包再 gzip，通常可比原始文本省约 60%–80% 空间；gzip 包和封面再拆成 32KiB BLOB 分块存入 D1，避免单行过大，也让本地脚本生成的单条 SQL 低于 D1 100KB 限制。封面超过 512KiB 时不保存，读者端自动生成文字封面。

注意容量：Cloudflare Workers Free 的 D1 是账号总计 5GB、最多 10 个数据库，但**单个数据库上限 500MB**。本项目当前只用一个 `novel-db`，所以免费版实际先受 500MB 单库上限约束；接近上限时需要清理、升级 Workers Paid（单库上限 10GB），或后续改成多 D1 分片。

## 本地开发

需要 Node.js 20+。

```bash
cd ~/workspace/novel
npm install
npm run check
npm run db:migrate:local
node scripts/books.mjs seed-demo --wrangler-local
npm run dev
```

打开 Wrangler 输出的本地地址，通常是 `http://localhost:8787`。

只想用轻量模拟环境测试导入：

```bash
npm run seed:demo -- --local
npm run books -- list --local
```

## 部署到 Cloudflare

先确认登录的是正确 Cloudflare 账号：

```bash
cd ~/workspace/novel
npm install
npx wrangler login
npx wrangler whoami
```

D1 数据库 `novel-db` 已创建，`database_id` 已写入 `wrangler.jsonc`。不需要添加付款方式。执行：

```bash
npm run deploy:cf
npm run seed:demo -- --remote
```

部署后访问 Wrangler 输出的 `workers.dev` 地址，并检查：

```bash
curl https://你的-worker地址/api/health
```

可选：立即手动同步一次公开书源。生产环境之后会按 Cron 每天自动同步。

```bash
npm run sync:sources -- --remote
```

绑定自有域名时，在 Cloudflare Dashboard 的 Worker 设置中添加 Custom Domain，或在 `wrangler.jsonc` 增加 `routes`。不要把 API Token、密码等密钥写进仓库。

## Cloudflare Workers Builds（GitHub 部署）

仓库：`bestmiao/novel`。在 Cloudflare Dashboard 连接该仓库时使用：

- Production branch：`main`
- Root directory：`/`（仓库根目录）
- Build command：`npm ci`
- Deploy command：`npm run deploy:cf`

`deploy:cf` 会先执行远程 D1 migration，再执行 `wrangler deploy`。`wrangler.jsonc` 已包含 D1 binding、`novel-db` 的 `database_id`、Cron 和 `workers_dev`。

## 本地导入小说

导入前先试运行，确认章节识别：

```bash
npm run import -- ./book.epub --dry-run
npm run import -- ./book.txt --dry-run --title 书名 --author 作者
```

导入远程 D1：

```bash
npm run import -- ./book.epub --remote --audience 男频 --category 都市
npm run import -- ./book.txt --remote \
  --title 书名 \
  --author 作者 \
  --audience 女频 \
  --category 现代言情 \
  --intro "小说简介" \
  --status 已完结 \
  --cover ./cover.jpg
```

同一书名+作者再次导入会更新正文；内容未变化会自动跳过。加 `--draft` 可先导入为草稿，之后用脚本发布。

管理命令：

```bash
npm run books -- list --remote
npm run books -- update <小说ID> --remote --audience 女频 --category 古代言情 --status 已完结
npm run books -- publish <小说ID> --remote
npm run books -- unpublish <小说ID> --remote
npm run books -- delete <小说ID> --remote
```

删除会同时删除 D1 记录、章节包分块和封面分块。公开书源同步来的书删除后会记录为已删除，后续自动同步不会再导入同一来源条目。

## 公开书源自动同步

`wrangler.jsonc` 已配置每天 `03:17 UTC` 执行 Cron。默认书源：

| 来源 | 默认范围 | 说明 |
| --- | --- | --- |
| Project Gutenberg | 中文、fiction、`copyright=false` | 通过 Gutendex 目录下载纯文本，并去掉 Gutenberg 头尾 |
| Standard Ebooks | 公开新书 Atom feed | 下载 EPUB；完整 OPDS 需要其 Patrons Circle 权限，默认不使用 |
| Internet Archive | 中文、1800–1929、明确公共领域/CC 标注 | 受限借阅或授权不明确的条目直接跳过 |

每个来源默认每次最多导入 1 本，避免一次 Cron 下载过多、占满 D1。同步会按以下规则去重：

1. 来源类型 + 来源 ID
2. 书名 + 作者
3. 正文 SHA-256 内容哈希

每本书详情页会显示来源和授权。同步状态可通过 `/api/health` 查看。公开书源的英文/中文主题会自动映射到站内分类，例如 `romance`→言情、`historical romance`→古代言情、`political fiction`→官场、`erotic fiction` / 情欲→男频言情、`mystery`→悬疑；已删除的男频主题（如玄幻、仙侠、科幻）归入其他；书源配置也可显式写 `"audience": "male"` / `"female"` / `"general"` 和 `"category"`。

### 修改书源配置

复制 `sources.example.json` 为自己的配置文件，修改后可手动同步：

```bash
cp sources.example.json sources.json
npm run sync:sources -- --remote --config ./sources.json
```

生产 Cron 使用 Worker 环境变量 `BOOK_SOURCES_JSON`。把 JSON 数组压缩成一行后，在 Cloudflare Dashboard 的 Worker Variables 中设置，或使用 Wrangler：

```bash
npx wrangler secret put BOOK_SOURCES_JSON
```

虽然它不是密码，但用 secret 方式可避免把私人 OPDS/RSS 地址写进公开仓库。配置格式见 `sources.example.json`。

支持的 `type` 只有：

- `gutenberg`
- `standard-ebooks`
- `internet-archive`
- `opds`
- `rss`

OPDS/RSS 只应填写公开或已获授权的来源。程序会拒绝其他自定义抓取类型。

常用字段：

```json
{
  "type": "opds",
  "name": "我的授权 OPDS",
  "enabled": true,
  "feedUrl": "https://example.com/catalog.opds",
  "limitPerRun": 2,
  "maxBookBytes": 12582912,
  "audience": "female",
  "category": "现代言情",
  "license": "以来源标注为准"
}
```

## 数据与备份

- D1：`novel-db`
- `content_objects`：章节包/封面对象元数据（key、类型、总字节数、分块数）
- `content_chunks`：每行最多 32KiB 的 BLOB 分块
- 章节包 key：`books/<book-id>/packs/<content-hash>-0000.json.gz`
- 封面 key：`books/<book-id>/cover-<content-hash>.jpg`

建议定期导出整个 D1，元数据、正文和封面会一起备份：

```bash
npx wrangler d1 export novel-db --remote --output=novel-db-backup.sql
```

## 测试

```bash
npm run check
npx wrangler deploy --dry-run
```

测试覆盖 TXT/EPUB 解析、章节识别、gzip 存储、Worker 只读 API、无后台路由、Gutenberg/Standard Ebooks/Internet Archive 同步与去重。
