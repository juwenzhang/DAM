> 状态：已实施。博客内容已迁移至 ImageKit + PostgreSQL + MongoDB + Redis；本地 `src/data/posts/`、`src/data/posts-index.json`、`public/` 与本地 fallback 已删除，站点静态资源统一走 ImageKit CDN。

# 博客存储迁移设计（本地文件 → ImageKit / PostgreSQL / MongoDB / Redis）

> 状态：设计稿，暂未实施。目标是把博客数据源从「仓库内 `posts/*.md` + `posts-index.json` + `public/blog-covers/`」平滑迁移到已有云资源，同时保持现有页面 Server Functions 接口与无密钥降级能力不变。

## 1. 现状盘点

| 数据         | 当前位置                            | 备注                                                                                                          |
| ------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 文章原始内容 | `src/data/posts/*.md`               | frontmatter 含 `slug`、`title`、`description`、`date`、`tags`、`coverImage`（无 `titleEn` / `descriptionEn`） |
| 文章索引     | `src/data/posts-index.json`         | 含 `titleEn`、`descriptionEn`、`filePath`，**当前是元数据超集**                                               |
| 封面图       | `public/blog-covers/<slug>.webp`    | 1200×630 WebP，`coverImage` 存站内路径                                                                        |
| 读取实现     | `src/features/blog/content.ts`      | `import.meta.glob` 构建期内联                                                                                 |
| 页面接口     | `src/features/blog/server.ts`       | `getPosts`、`getPostBySlug`                                                                                   |
| 其他直接读取 | `sitemap[.]xml.ts`、`llms[.]txt.ts` | 直接调用 `readPostsIndex()`（同步）                                                                           |

关键现状问题：

- 发布文章必须改仓库 + 重新部署，无法在线更新。
- 元数据在 index 与 frontmatter 两处重复（尤其 `titleEn` / `descriptionEn` 只在 index）。
- 图片与 `.md` 均随仓库打包，随文件增多变重。

## 2. 存储职责划分（单一事实源）

原则：**每一类数据只有一个写入源，其余存储均为派生 / 缓存，可随时重建。**

| 存储                       | 角色                   | 存什么                                                                              | 不存什么                                    |
| -------------------------- | ---------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| **ImageKit**               | Blob / 媒体 DAM        | `.md` 原始文件、封面图、正文图片、Logo / 头像 / 装饰等静态媒体                      | 结构化索引、草稿清单、业务状态              |
| **PostgreSQL（Supabase）** | 结构化元数据**事实源** | 文章元数据、状态、翻译、标签、版本指针、媒体登记                                    | Markdown 正文、大块 HTML                    |
| **MongoDB Atlas**          | 派生读模型 + 搜索      | 解析后的文档快照（meta + html + toc + sourceHash）、Atlas Search 索引；可选浏览统计 | 唯一事实元数据（需能从 PG + ImageKit 重建） |
| **Redis（Upstash）**       | 热缓存 / 协调          | 列表索引缓存、详情渲染缓存、版本计数器、发布锁、限流计数                            | 唯一持久数据                                |
| 仓库内 `src/data`          | 离线降级 / 回退        | 现有 6 篇文章与索引，保留为 fallback 数据源                                         | 上线后不作为线上主数据源                    |

### 推荐读写链路

**列表页 / 首页 / sitemap / llms.txt**

```text
getPosts()
  → Redis: blog:index:v{ver}
  → miss: PostgreSQL（published + 按 date desc + tags + translations）
  → 回写 Redis（TTL 300s）
  → 任一步异常：降级读取仓库内 posts-index.json
```

**详情页**

```text
getPostBySlug(slug)
  → Redis: blog:post:{slug}:v{ver}
  → miss: PostgreSQL 取 meta + 当前 markdown_path/version
  → MongoDB: post_documents（version 匹配则取已渲染 html/toc）
  → miss: 从 ImageKit 拉取原始 .md（path 来自 PG）→ parseMarkdown（sanitize + TOC）
  → 写 MongoDB 快照 + 回写 Redis（TTL 1h）
  → 任一步异常：降级读取仓库内 Markdown
```

**发布 / 更新（唯一写链路，CLI 或未来管理端 Server Function）**

```text
校验 frontmatter → 计算 contentHash / version
  → 封面：frontmatter 未指定 coverImage 时自动生成（imglink.ai → sharp 1200×630 WebP，失败走本地 fallback）
  → 上传 .md、封面、正文图到 ImageKit（dam-* 版本化路径）
  → PostgreSQL 事务：upsert post / translations / tags，追加 post_versions，切换当前版本指针
  → Redis：递增 blog:version（或删除失效 key）
  → MongoDB：幂等 upsert post_documents（按 slug + contentHash）
  → 预热 Redis（可选）→ 验证
```

**回滚**：PostgreSQL 把当前版本指针切回上一版 `post_versions` → 递增 Redis 版本 → 同步 MongoDB 快照。

## 3. PostgreSQL 表结构设计（草案）

已安装 `pg` 依赖，Server Function / 脚本可直接用 `POSTGRES_URL`（Supabase 集成已注入 pooler 连接串）。连接采用池化 + 小连接数，适配 Vercel Serverless。

```sql
-- 文章主表（事实源）
create table posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  title text not null,
  description text not null,
  published_date date not null,
  cover_image_path text,              -- ImageKit 路径，如 dam-blog-covers/<slug>/<version>.webp
  markdown_path text,                 -- ImageKit 路径，如 dam-posts/<slug>/<version>.md
  markdown_version text not null,
  content_hash text not null,         -- sha256(markdown 原文)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

-- 多语言文案（当前 zh-CN 默认 + en，对应 PostMeta.title/titleEn/description/descriptionEn）
create table post_translations (
  post_id uuid not null references posts(id) on delete cascade,
  locale text not null check (locale in ('zh-CN', 'en')),
  title text not null,
  description text not null,
  primary key (post_id, locale)
);

-- 标签
create table tags (
  id bigserial primary key,
  slug text not null unique
);
create table post_tags (
  post_id uuid not null references posts(id) on delete cascade,
  tag_id bigint not null references tags(id) on delete cascade,
  primary key (post_id, tag_id)
);

-- 版本历史（ImageKit 不可变路径 + 回滚）
create table post_versions (
  id bigserial primary key,
  post_id uuid not null references posts(id) on delete cascade,
  version text not null,              -- 如 20261220T101530Z 或内容短哈希
  markdown_path text not null,
  content_hash text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (post_id, version)
);

-- 媒体登记（可选，用于盘点 Logo / 截图 / 封面与 customMetadata）
create table media_assets (
  id uuid primary key default gen_random_uuid(),
  file_id text unique,                -- ImageKit fileId
  path text not null unique,          -- ImageKit 路径
  kind text not null,                 -- cover / content / logo / avatar / decor
  owner_type text,                    -- post / project / experience
  owner_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
```

说明：

- 当前前端的 `PostMeta` 保持兼容：由 `posts` + `post_translations` + `post_tags` 映射生成 `titleEn` / `descriptionEn` / `tags`。
- `posts.title` / `description` 存默认语言（zh-CN），`post_translations` 可同时存 `zh-CN` 与 `en`；迁移时把 index 里的 `titleEn` / `descriptionEn` 回填。
- RLS：开启后仅允许服务端 Service Role / 直连访问；如未来浏览器端查询，只开放 `status = 'published'` 的 select。
- 迁移脚本放 `scripts/`，SQL 文件放 `supabase/migrations/`（或 `db/migrations/`），按序执行。

## 4. MongoDB 文档模型（派生读模型 + 搜索）

集合 `post_documents`：

```json
{
  "_id": "mcp-tool-protocol-design-star",
  "slug": "mcp-tool-protocol-design-star",
  "version": "20261220T101530Z",
  "contentHash": "sha256:...",
  "meta": {
    "title": "...",
    "titleEn": "...",
    "description": "...",
    "descriptionEn": "...",
    "date": "2026-12-20",
    "tags": ["mcp", "protocol-design"],
    "coverImage": "https://ik.imagekit.io/<id>/dam-blog-covers/...webp",
    "filePath": "dam-posts/mcp-tool-protocol-design-star/20261220T101530Z.md"
  },
  "html": "<h1>...</h1>",
  "toc": [{ "id": "star-总览", "text": "STAR 总览", "level": 2 }],
  "sourceMarkdown": "---\nslug: ...",
  "updatedAt": "2026-12-20T10:15:30.000Z"
}
```

用途：

1. 详情页免重复解析 Markdown（命中条件：`version` 与 PostgreSQL 当前版本一致）。
2. 后续新增 `/blog` 站内搜索、AI / MCP 检索时创建 Atlas Search 索引（字段：`meta.title`、`meta.description`、`sourceMarkdown`、`meta.tags`）。
3. 备用快照：ImageKit 抖动时仍可降级输出已发布内容。

约束：Mongo 永远不是主数据源；可由 PostgreSQL + ImageKit 全量重建（提供 `scripts/rebuild-blog-read-model.ts`）。

## 5. Redis 缓存与 Key 设计

| Key                        | 值                          | TTL      | 说明                                |
| -------------------------- | --------------------------- | -------- | ----------------------------------- |
| `blog:version`             | 整数（INCR 递增）           | 永久     | 任何发布 / 回滚后递增，用于整体失效 |
| `blog:index:v{ver}`        | `PostMeta[]` JSON           | 300s     | 列表 / sitemap / llms 共用          |
| `blog:post:{slug}:v{ver}`  | `Post`（含 html / toc）JSON | 3600s    | 详情页渲染结果                      |
| `blog:publish-lock:{slug}` | 随机 token（SET NX EX）     | 60s      | 同 slug 并发发布互斥                |
| `ratelimit:admin:*`        | 计数器                      | 窗口时长 | 管理端上传 / 发布限流               |

缓存策略：

- 使用 `INCR blog:version` 整体失效，比逐 key 删除简单可靠；版本号变化后旧 key 自然过期，可按需惰性清理。
- Redis 不可用时直接穿透到 PG / MongoDB / ImageKit，不阻塞页面。
- 缓存 value 带 schema 版本字段（如 `cacheSchema: 1`），结构变更时 bump schema 直接失效。

## 6. 代码结构规划

```text
src/features/blog/
  index.ts             # 类型（PostMeta / Post）保持不变
  server.ts            # 对页面暴露的 getPosts / getPostBySlug 保持不变（内部改调 repository）
  repository.ts        # 统一数据访问接口 + 多级降级编排
  sources/
    local.ts           # 现有 content.ts 逻辑（fallback）
    postgres.ts        # pg 查询 / 映射
    mongodb.ts         # 读模型读写
    redis.ts           # 缓存封装（ioredis 已安装）
    imagekit.ts        # 拉取原始 .md（与 media/imagekit.server.ts 共用客户端）
  content.ts           # 保留为本地 fallback 实现
  cover.ts             # 封面自动生成核心（imglink + sharp + fallback），脚本与 Server Function 共用
scripts/
  migrate-blog-to-storage.ts   # 一次性迁移现有 6 篇 + 封面
  publish-blog.ts              # 发布 / 更新（pnpm blog:publish <file>），自动生成并上传封面
  rebuild-blog-read-model.ts   # 重建 Mongo 读模型
```

环境变量/开关：

- 复用现有 `POSTGRES_URL`、`MONGODB_URI`、`REDIS_URL`、`IMAGEKIT_*`。
- 封面生成：`IMGLINK_API_KEY`（可选，仅发布脚本 / 服务端使用；未配置时走匿名额度或本地 fallback）。
- 新增非密钥开关（可选）`BLOG_SOURCE=local|remote`（默认 `local`，迁移完成并验证后改 `remote`）；或按必需依赖是否齐全自动选择，建议显式开关，避免半配置状态读脏数据。
- 所有远程源失败必须降级到 `local` 并记录日志，符合「外部接口失败不能整页崩溃」。

需要同步改造的位置：

- `sitemap[.]xml.ts`、`llms[.]txt.ts`：改为 `await getPosts()`（或共享的 `getPosts`），注意错误处理与降级。
- `blog/$slug.tsx`：`head` 中 `modifiedTime` 可改用 `updatedAt`（当前用 `date`）。
- `scripts/generate-blog-covers.mjs`：重构为调用 `src/modules/media/infrastructure/cover.server.ts` 的薄 CLI；发布时由服务端自动生成封面并上传（用户无需手动找图），`coverImage` 存储值从站内路径改为 ImageKit 路径 / URL（映射时兼容两种）。

## 7. 迁移实施路线（建议顺序）

| 阶段                   | 内容                                                                                                                          | 验收                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 0. 准备                | 按 `docs/guides/imagekit-operations.md` 配置 ImageKit（密钥、自定义元数据字段、目录约定）；确认 PG / Mongo / Redis 连通性     | 三项 ImageKit 密钥填入 `.env.local`；连通性脚本通过             |
| 1. ImageKit 落地       | 上传现有 6 篇 `.md` 与封面图到版本化路径；验证 CDN 读取与变换参数                                                             | 浏览器 / curl 可访问 `.md` 与封面；截图 / 封面变换正常          |
| 2. PostgreSQL + 读接口 | 建表；回填 6 篇文章元数据与翻译；实现 `repository.ts` + `sources/postgres.ts` + `sources/local.ts`；`BLOG_SOURCE=remote` 灰度 | 列表 / 详情 / sitemap / llms 与迁移前一致；关闭远程自动降级本地 |
| 3. Redis 缓存          | 列表索引与详情缓存、`blog:version` 失效、发布锁                                                                               | 命中缓存后响应更快；发布后无需重启即更新；Redis 停用不影响页面  |
| 4. MongoDB 读模型      | 写快照与 PNG→解析降级；新增重建脚本；可选 Atlas Search                                                                        | 详情页可命中 Mongo 快照；Mongo 停用自动回源 ImageKit            |
| 5. 发布流水线          | `publish-blog.ts`（上传 + 事务 + 失效 + 验证）、回滚命令；文档更新                                                            | 单条命令发布新文章 / 更新旧文章 / 回滚旧版本                    |
| 6. 收尾                | 更新 `content-workflow.md`、`overview.md`、roadmap；保留本地数据作为 fallback                                                 | 文档与新流程一致；`BLOG_SOURCE=local` 仍可离线开发              |

## 8. 风险与决策点

- **双写一致性**：PostgreSQL 是唯一事实源；ImageKit / Mongo / Redis 失败时通过发布任务重试与重建脚本修复，不做分布式事务。
- **ImageKit `.md` 缓存**：用版本化不可变路径（`dam-posts/<slug>/<version>.md`）彻底规避 CDN 覆盖缓存问题，旧版本可保留用于回滚。
- **frontmatter 与索引重复**：迁移后以 `.md` frontmatter 为写作输入（含可选 `titleEn` / `descriptionEn`），发布脚本解析并写入 PG；线上列表读 PG，不再手改 `posts-index.json`。
- **Supabase 贴近浏览器？** 当前全部数据访问走 Server Functions，暂不需要在前端暴露数据库；后续若直接用 Supabase Auth / RLS，再评估。
- **MongoDB 必要性**：短期只用于渲染快照与搜索；如果暂时不想接搜索，可延后到阶段 4，不影响前 3 阶段交付。
- **连接数**：Vercel Serverless 环境下 PostgreSQL 必须走 Supabase pooler（`POSTGRES_URL`），Redis 走 Upstash HTTPS/TLS `REDIS_URL`，Mongo 复用 SDK 连接单例。
