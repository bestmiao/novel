# novel

Cloudflare Workers + D1 小说阅读站（D1-only）。**只有读者端，没有后台管理页面、管理员登录或网页上传。**

- 全站访问密码门（Worker secret `SITE_PASSWORD`，至少 6 位，可用 6 位数字），登录后 7 天安全 Cookie 会话
- 首页书架、搜索、继续阅读、热门推荐
- 分类只有男频五类：都市、重生、官场、言情、黑道（首页可按全部或单类筛选）
- 小说详情、来源/授权标注、章节目录
- 阅读页：字号、夜间模式、本章进度、上一章/下一章
- 本地书架与阅读进度保存在浏览器 `localStorage`；加入书架时只向服务端上报书 ID 保护计数（不存用户身份），同步更新/低分过滤/繁转简失败都不会删除已加入书架的书，移出书架且保护计数清零后才可按规则清理；现有本地书架打开网站时自动补报
- 本地脚本导入 TXT/EPUB，自动识别章节
- 元数据、章节索引、gzip 章节包和封面全部存 D1；正文/封面拆成 32KiB BLOB 分块
- 公开书源每天由 Worker Cron 自动同步、去重、压缩存储；中文书名/作者/简介/章节名/正文统一繁转简，转换后仍明显繁体的中文书跳过
- 只收现代白话简体小说：同步和本地导入都会做古文检测，古文、文言、半文半白明显的小说不导入；存量古文书同步时删除或下架，已加入书架受保护的除外
- 默认只接中文维基文库现代白话精选、Project Gutenberg 现代中文、Internet Archive 现代中文公共领域/开放获取全文，以及配置的公开/授权 OPDS/RSS；不抓盗版小说站
- 五类各有一本原创小说（都市、重生、官场、言情、黑道），作者林小满，标注原创，每本至少 20 章，同步时自动种子导入 D1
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
npm run import -- ./book.epub --remote --category 都市
npm run import -- ./book.txt --remote \
  --title 书名 \
  --author 作者 \
  --category 言情 \
  --intro "小说简介" \
  --status 已完结 \
  --cover ./cover.jpg
```

同一书名+作者再次导入会更新正文；内容未变化会自动跳过。加 `--draft` 可先导入为草稿，之后用脚本发布。

原创小说种子（五类各一本，现代白话简体）：

```bash
npm run build:original
npm run seed:original -- --remote
```

管理命令：

```bash
npm run books -- list --remote
npm run books -- update <小说ID> --remote --category 言情 --status 已完结
npm run books -- publish <小说ID> --remote
npm run books -- unpublish <小说ID> --remote
npm run books -- delete <小说ID> --remote
```

删除会同时删除 D1 记录、章节包分块和封面分块；已加入书架受保护的书脚本会拒绝下架/删除，移出书架后再清理。公开书源同步来的书删除后会记录为已删除，后续自动同步不会再导入同一来源条目。

## 公开书源自动同步

`wrangler.jsonc` 已配置每天 `0 17 * * *`（UTC）执行 Cron，即**北京时间每天凌晨 01:00** 更新。默认书源：

| 来源 | 默认范围 | 说明 |
| --- | --- | --- |
| 中文维基文库现代白话精选 | 鲁迅、老舍、郁达夫、穆时英、刘呐鸥等现代白话作品 | MediaWiki API 批量读取章节子页/显式页面，覆盖都市、官场、言情 |
| Project Gutenberg 现代中文 | 鲁迅、老舍等现代中文目录 | Gutendex 搜索；逐本核对 `Public domain` 后下载全文，古文检测不过跳过 |
| Internet Archive 现代中文 | 1919-1975 中文、明确公共领域/CC 标注 | 受限借阅、授权不明确或古文检测不过的条目直接跳过 |

网站首页搜索框下方和“我的”页都有“手动更新”按钮。点击后输入密码即可立即同步；接口有 5 分钟冷却、防重复同步和失败次数限制。全站访问密码只通过 Worker secret `SITE_PASSWORD` 设置，手动更新密码保持独立、只通过 Worker secret `MANUAL_SYNC_PASSWORD` 设置，不要写进代码、仓库或本文档：

```bash
npx wrangler secret put SITE_PASSWORD
npx wrangler secret put MANUAL_SYNC_PASSWORD
```

`wrangler.jsonc` 已设置 `keep_vars: true` 并声明这两个 secret 为必填，Git 自动部署会保留 Cloudflare 后台设置的变量和密钥，不会覆盖或删除。

默认书源只保留现代中文来源。只加入现代白话简体、高分/高热度书：有星级评分需至少 4.0 分且至少 50 个评价；无星级时下载量需至少 10000，或收藏/借阅等热度至少 1000；中文维基文库只保留人工精选的现代白话作品。古文、文言、半文半白明显的小说即使评分高也不导入，言情类也不收古典成人小说。低分或无可靠评分/热度数据的书跳过，详情页显示评分/热度来源。为适应 Workers Free 每 invocation 50 个外部子请求（重定向也计数），默认书源按 D1 中保存的轮转位置分批跑：每次手动/凌晨同步最多跑 3 个书源、最多导入 3 本，手动更新可提前推进。同步开始会先清理存量古文书并种子导入五类原创小说；已加入书架受保护的古文书保留，移出书架后才清理。整批最多发起 18 次外部 fetch（按每次含一次重定向估算约 36 个子请求，留有余量），每源最多检查 8 个未处理候选、最多尝试下载 2 本；已导入/已删除/分类不符的候选批量预检，不再逐本重复请求。同步时不额外下载远程封面（EPUB 内嵌封面仍保留），无封面时生成文字封面。预算不足时未跑完的书源会留到下次优先继续。D1 内容达到 450MB 后自动停止同步，避免撑爆免费版 500MB 单库上限。同步会按以下规则去重：

1. 来源类型 + 来源 ID
2. 书名 + 作者
3. 正文 SHA-256 内容哈希

每本书详情页会显示来源和授权。同步状态可通过 `/api/health` 查看。公开书源的英文/中文主题会自动映射到站内五类，例如 `romance` / `historical romance`→言情、`political fiction`→官场、`erotic fiction` / 情欲→言情、穿越→重生、职场/家庭→都市、黑帮/江湖/`mafia`→黑道；无法归入都市、重生、官场、言情、黑道的书会跳过，不进站内。书源配置可显式写 `"category"`（只能是五类之一）。

Standard Ebooks、Unglue.it、Open Library、Feedbooks、Global Grey、HathiTrust 未默认启用：默认站内只收现代白话简体中文小说，英文公共领域书源不再默认导入；自定义 OPDS/RSS 仍可配置公开/授权来源，但同样要过现代白话简体检测。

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

- `wikisource`
- `gutenberg`
- `standard-ebooks`
- `internet-archive`
- `unglue`
- `open-library`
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
  "limitPerRun": 1,
  "maxBookBytes": 8388608,
  "category": "言情",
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

测试覆盖 TXT/EPUB 解析、章节识别、gzip 存储、Worker 只读 API、无后台路由、维基文库/Gutenberg/Standard Ebooks/Internet Archive/Unglue.it/Open Library 同步与去重，北京时间凌晨 01:00 的 Cron 配置、手动更新密码校验/冷却/防重复同步、书源分批轮转、子请求预算模拟、繁转简、现代白话古文检测、存量古文清理与书架保护，以及五类原创小说各至少一本、每本至少 20 章。
