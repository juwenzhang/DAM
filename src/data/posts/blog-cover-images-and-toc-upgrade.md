---
slug: blog-cover-images-and-toc-upgrade
title: 给博客加上封面图和目录导航：imglink.ai、Markdown TOC 与一次完整的体验升级
description: 记录 DAM 博客的一次体验升级：用 imglink.ai 按 URL 为每篇文章生成统一风格的封面图并落地为本地 WebP，同时在文章详情页实现服务端提取的 TOC 导航、滚动高亮和移动端折叠目录。包含 STAR 复盘、实现细节、踩坑与可复用 SOP。
date: 2026-12-20
tags: [blog, imglink, toc, tanstack-start, markdown, ux]
coverImage: /blog-covers/blog-cover-images-and-toc-upgrade.webp
---

# 给博客加上封面图和目录导航：imglink.ai、Markdown TOC 与一次完整的体验升级

博客上线到现在，内容慢慢多了起来，但有两个体验问题越来越明显：

1. 列表页每篇文章只有文字卡片，缺少一眼可识别的视觉锚点；
2. 长文章详情页没有目录，读到一半想回看某个小节，只能疯狂向上滚。

这篇文章记录我如何一次性补齐这两块：**用 imglink.ai 为每篇文章生成封面图并本地化优化**，以及**在 Markdown 解析阶段提取标题、在详情页实现响应式 TOC 导航**。同样按 STAR 法则整理，并沉淀成以后新增文章时可以照做的 SOP。

---

## 1. STAR 总览

| 阶段 | 内容 |
| --- | --- |
| **Situation** | 博客列表只有文字卡片，文章详情动辄上万字却没有目录；站点已有统一的手帐拼贴视觉与 Markdown 渲染管线 |
| **Task** | 为每篇日志生成风格统一的封面并展示在列表 / 详情 / OG；为详情页提供可点击、可滚动高亮、桌面端粘性侧栏、移动端折叠的 TOC，且不破坏现有 Markdown 安全与代码块能力 |
| **Action** | 评估 imglink.ai URL 生图 API；编写封面生成脚本并落地 WebP；扩展 Markdown 解析器生成标题 id 与 `toc`；实现 `ArticleToc` 与滚动高亮；更新索引、i18n、样式与文档；构建并验证 |
| **Result** | 3 篇日志全部拥有 1200×630 封面（约 144–160KB WebP）；详情页 TOC 支持 h2/h3、桌面粘性目录、移动端折叠、当前章节高亮与平滑滚动；原有的 Mermaid / 代码复制 / sanitize 均保持正常 |

---

## 2. Situation：为什么现在要升级博客展示

DAM 的博客区很轻量：

- 文章是 `src/data/posts/*.md`；
- 元数据统一登记在 `src/data/posts-index.json`；
- 列表页由 `PostCard` 渲染；
- 详情页由 Server Function 读取 Markdown、解析成 HTML 后交给 `MarkdownContent`。

这套结构足够简单，也方便构建期内联，但随着文章变长，两个问题变得突出：

### 2.1 列表页缺少视觉入口

之前的列表卡片只有日期、标签、标题、摘要，信息密度够，但页面看起来像纯文本列表。打开博客首页时，读者的第一眼没有“图片 / 主题”的线索，也不容易快速区分不同文章。

### 2.2 详情页缺少目录

长文章包含大量二级、三级标题。没有目录时：

- 想跳到“安全边界”或“验证结果”只能手动滚动；
- 读到后面想回到前面的小节，定位成本很高；
- 移动端尤其不友好。

这正好是一个可以通过“小步升级”解决的具体问题：不改变内容生产流程，只在展示层做增强。

---

## 3. Task：目标与非目标

### 目标

**封面图部分：**

1. 每篇文章有一张 1200×630 的封面图；
2. 视觉风格与站点一致：暖棕桌面、手帐拼贴、樱花粉与余烬橙、奶油纸质感；
3. 列表页、详情页、SEO `og:image` 都能使用同一张封面；
4. 图片在运行时不能依赖外部生图接口：生成后落地到本地并压缩。

**TOC 部分：**

1. 详情页自动提取文章里的 `h2` / `h3` 生成目录，不需要手写；
2. 标题拥有稳定 `id`，支持目录点击跳转；
3. 桌面端显示粘性侧栏，移动端折叠在文章顶部；
4. 滚动时高亮当前章节，尊重 `prefers-reduced-motion`；
5. 不破坏现有 Markdown 管线：sanitize、Mermaid、代码高亮、代码复制。

### 非目标

- 不引入重量级 Markdown 编辑器或 CMS；
- 不把生图 API Key 放到浏览器端，也不在页面渲染时实时调用；
- 不做评论、阅读进度条等额外功能，先把“封面 + 目录”做扎实。

---

## 4. Action：封面图——用 imglink.ai 生成，再本地化

### 4.1 为什么选 imglink.ai

imglink.ai 的 API 非常简单：一个 GET 请求，参数包含 `prompt`、`width`、`height`、`version`、`model`、`key`。

```text
GET https://imglink.ai/images?prompt=...&width=1200&height=630&version=1
```

它的特点：

- **确定性缓存**：相同 `prompt + version` 返回同一张图，适合封面这种一次生成、长期使用的场景；
- **尺寸可控**：直接生成 1200×630，正好是 Open Graph 推荐尺寸；
- **匿名可用但限流**：`key=anonymous` 适合测试，但共享限流；在连续生成后再次请求时也会遇到 `429 Too Many Requests`；
- **首次较慢**：第一张生成大约需要 10 秒，之后命中缓存会快很多。

测试后我的结论是：**可以用，但不要在线热链接**。正确姿势是：

1. 用 imglink.ai 生成；
2. 下载并压缩成 WebP；
3. 存进 `public/blog-covers/`；
4. 页面直接引用本地静态文件。

这样运行时零外部依赖、速度稳定，也避免匿名 key 限流导致线上图片裂开。

### 4.2 三个提示词的设计

封面不是随便生成一张“科技感图片”。为了和站点的暖屋手帐拼贴风格一致，我固定了提示词骨架：

- 俯拍手帐拼贴（top-down flat lay）
- 深胡桃木桌面（dark walnut desk）
- 奶油纸纹理（cream paper texture）
- 樱花粉 + 余烬橙点缀（muted sakura pink and ember orange）
- 手绘编辑插画感（cozy editorial illustration）
- 不要可读文字、不要水印（no readable text, no watermark）

再按文章主题替换主体：

| 文章 | 主体意象 |
| --- | --- |
| 博客封面 + TOC 升级 | 摊开的代码手帐、手写笔记与飘落樱花 |
| MCP 工具套件实践 | 工具箱、数据库圆柱、消息信封、向量节点、指南针与清单 |
| TanStack + Paraglide 切换 | 两本交叠的笔记本、中文/英文笔迹、发光球体与弧形箭头 |

> 一个真实的踩坑：第一版“博客升级”封面里，模型把“目录 / 文章布局”理解成了旅行手帐，画面上还出现了大段与文章无关的标题文字。后来把提示词收得更克制，只保留“代码手帐 + 樱花 + 深棕桌面”三个核心意象，画面才回到“在桌前写技术日志”的感觉。

### 4.3 生图脚本

把流程固化成脚本 `scripts/generate-blog-covers.mjs`：

- 读取每篇文章的 `slug` 和提示词；
- 请求 imglink.ai；
- 用项目已有的 `sharp` 压缩为 1200×630 WebP（质量 82）；
- 输出到 `public/blog-covers/<slug>.webp`。

核心逻辑：

```js
const url = new URL("https://imglink.ai/images");
url.searchParams.set("prompt", prompt);
url.searchParams.set("width", "1200");
url.searchParams.set("height", "630");
url.searchParams.set("version", "1");
url.searchParams.set("model", "nano-banana-2");
url.searchParams.set("key", process.env.IMGLINK_API_KEY || "anonymous");

const response = await fetch(url);
const source = Buffer.from(await response.arrayBuffer());
await sharp(source)
  .resize(1200, 630, { fit: "cover" })
  .webp({ quality: 82 })
  .toFile(output);
```

支持按文章单独重跑：

```bash
pnpm generate-covers -- --only blog-cover-images-and-toc-upgrade
```

如果配置了 `IMGLINK_API_KEY`，脚本优先使用自己的 key；否则回退匿名 key。生成结果：

| 文件 | 尺寸 | 大小 |
| --- | --- | --- |
| `public/blog-covers/blog-cover-images-and-toc-upgrade.webp` | 1200×630 | 约 160KB |
| `public/blog-covers/i18n-locale-switch-without-reload.webp` | 1200×630 | 约 151KB |
| `public/blog-covers/mcp-tool-suites-practice-sop-star.webp` | 1200×630 | 约 144KB |

### 4.4 列表、详情与 SEO 的封面展示

封面路径登记在 `posts-index.json` 的 `coverImage` 字段里，这样列表页和详情页用同一份数据：

```json
{
  "slug": "blog-cover-images-and-toc-upgrade",
  "coverImage": "/blog-covers/blog-cover-images-and-toc-upgrade.webp"
}
```

**列表卡片**：在 `PostCard` 中，如果有封面就渲染一个 16:9 缩略图；桌面端卡片变为两栏（左图右文），移动端自动堆叠。使用 `loading="lazy"`、`decoding="async"` 和固定宽高避免布局抖动。

**详情页**：`PostDetail` 在标题与摘要之后渲染大幅封面，作为文章的头图；同时保留原有的 `hud-corners` 手帐边框语言。

**SEO**：`src/routes/blog/$slug.tsx` 原本就已经把 `post.coverImage` 传给 `pageHead()`，所以只要索引里填了路径，`og:image` / `twitter:image` 就会自动切换成文章封面。

一个小细节：封面图放在 `public/blog-covers/` 下，是站内绝对路径 `/blog-covers/...`，`absoluteUrl()` 会自动拼成完整域名。

---

## 5. Action：TOC——在解析阶段生成，在渲染层导航

### 5.1 为什么在服务端解析 TOC

有几种常见做法：

1. 浏览器里等 DOM 渲染完再 `querySelectorAll("h2, h3")`；
2. 在 Markdown 渲染时生成标题 id，并把目录作为数据返回；
3. 手动在 frontmatter 里维护目录。

方案 1 在 SSR 首屏没有目录，容易出现布局闪动；方案 3 维护成本高、容易和正文不同步。最终选择 **方案 2：在 `parseMarkdown()` 阶段完成 TOC 提取和标题 id 生成**。

这样做的收益：

- Server Function 返回的数据自带 `toc`，客户端不需要二次解析；
- SSR 输出的标题自带 `id`，首屏即有目录结构；
- 目录和正文来自同一棵树，不会出现标题不同步。

### 5.2 Markdown 管线里的位置

原有的解析管线是：

```ts
unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize)
  .use(rehypeMermaid)
  .use(rehypePrettyCode, { theme: "poimandres" });
```

新增的 `rehypeToc` 放在 **`rehypeSanitize` 之后**：

```ts
.use(rehypeSanitize)
.use(rehypeMermaid)
.use(rehypePrettyCode, { theme: "poimandres" })
.use(rehypeToc(toc));
```

原因有两个：

1. 如果放在 sanitize 之前，我们生成的 `id` 可能被清理，或者被加上 clobber 前缀；
2. 放在 sanitize 之后，输入已经是安全 HTML，`rehypeToc` 只负责遍历 `h2` / `h3`、写入 `id`、收集纯文本，不引入新的安全风险。

### 5.3 标题 id 的生成规则

标题 id 需要同时满足：

- 稳定：同一篇 Markdown 每次解析得到相同 id；
- 可读：尽量保留标题文本，支持中文；
- 唯一：重复标题不能冲突；
- 安全：去掉标点和 HTML 噪声。

实现：

```ts
function slugifyHeading(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[\s\u3000]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}
```

几个关键点：

- 使用 Unicode 属性 `\p{L}` / `\p{N}`，中文、英文、数字都能保留；
- `NFKC` 规范化全角字符和兼容字符；
- 空格转连字符，标点去掉，连续 `-` 合并；
- 如果标题被清空，回退为 `section-N`；
- 用 `Map<string, number>` 去重：重复标题生成 `id`、`id-2`、`id-3`。

最终 `parseMarkdown()` 返回：

```ts
export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface ParsedMarkdown {
  frontmatter: Record<string, unknown>;
  html: string;
  toc: TocItem[];
}
```

`getPostBySlug` 把 `toc` 和 `html` 一起返回给前端：

```ts
const { html, toc } = await parseMarkdown(source);
return { ...entry, html, toc };
```

### 5.4 `ArticleToc` 组件：桌面粘性侧栏 + 移动端折叠

新增 `src/features/blog/toc.tsx`，对外提供：

```tsx
<ArticleToc items={post.toc} variant="desktop" />
<ArticleToc items={post.toc} variant="mobile" />
```

#### 布局

详情页的正文区域变为两栏：

```tsx
<div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_15rem] xl:items-start">
  <div className="min-w-0">
    <ArticleToc items={post.toc} variant="mobile" />
    <MarkdownContent html={post.html} />
  </div>
  <ArticleToc items={post.toc} variant="desktop" />
</div>
```

- `xl` 以上：右侧 15rem 粘性侧栏，`sticky top-24`，目录过长时内部独立滚动；
- `xl` 以下：目录折叠在正文顶部，使用原生 `<details>` / `<summary>`，不引入额外状态库。

#### 当前章节高亮

`useActiveHeading` 监听滚动事件，用 `requestAnimationFrame` 节流：

```ts
const offset = 128;
let current = elements[0]?.id ?? "";

for (const element of elements) {
  if (element.getBoundingClientRect().top <= offset) {
    current = element.id;
  } else {
    break;
  }
}
```

- 偏移量 `128px` 给 sticky header 留出空间；
- 距离页面底部 4px 内时，直接高亮最后一个标题，避免最后一个短章节永远无法激活；
- 只有 `activeId` 真正变化时才调用 `setActiveId`，减少无效渲染；
- 同时监听 `resize`，窗口尺寸变化后重新计算。

#### 点击跳转与无障碍

- 目录项使用 `<a href="#id">`，但 `onClick` 里 `preventDefault()` + `scrollIntoView()`；
- 根据 `prefers-reduced-motion` 选择 `smooth` 或 `auto`；
- 当前项设置 `aria-current="location"`；
- 移动端点击后自动关闭 `<details>`，避免目录长时间挡住正文；
- CSS 为 `.prose :is(h2, h3, h4)` 设置 `scroll-margin-top: 6rem`，跳转后标题不会被 sticky header 遮挡。

一个小设计取舍：**目录点击不修改浏览器 hash**。因为项目的滚动恢复 key 使用的是 canonical `location.href`（包含 hash），如果用 Router 导航更新 hash，会触发一次新的路由加载和滚动恢复计算，容易和 TOC 自己的 `scrollIntoView` 打架。标题 id 仍然保留，后续如果要支持“分享锚点”，可以单独用 `history.replaceState` 保留 state 的方式扩展。

### 5.5 i18n 与文案

TOC 的可视文案同样走 Paraglide，不写死在组件里：

```json
// messages/zh-CN.json
{
  "blog_toc_kicker": "On This Page",
  "blog_toc_title": "本文目录",
  "blog_toc_aria": "文章目录"
}
```

```json
// messages/en.json
{
  "blog_toc_kicker": "On This Page",
  "blog_toc_title": "Contents",
  "blog_toc_aria": "Article table of contents"
}
```

组件内用 `const m = useM()` 读取；切换中英文时，目录标题和无障碍标签同步切换，文章正文本身仍保持 Markdown 原文。

---

## 6. Result：最终效果与验证

### 6.1 封面图

- 3 篇文章都有了统一风格的封面，存放在 `public/blog-covers/`；
- 列表卡片展示缩略图，桌面端左图右文，移动端上图下文；
- 详情页展示大幅头图；
- `og:image` / `twitter:image` 自动使用文章封面；
- 每张图 1200×630、WebP 格式，文件大小 144–160KB。

### 6.2 TOC

- 文章详情页自动生成目录，不需要在 Markdown 里手写；
- 桌面端右侧粘性目录，移动端顶部可折叠目录；
- 滚动时当前章节高亮；
- 点击目录平滑跳转，标题不会被吸顶导航挡住；
- 尊重 `prefers-reduced-motion`；
- 中英文切换时目录标签同步更新；
- 本篇日志本身就是“吃自己的狗粮”：上面的目录就是这篇文章运行时生成的。

### 6.3 验证方式

```bash
pnpm generate-covers
pnpm exec biome check
pnpm exec tsc --noEmit
pnpm build
pnpm preview --port 4173
```

浏览器检查清单：

1. `/blog` 列表页每张卡片都有封面，图片不变形、不产生明显布局抖动；
2. 打开任意文章，详情页头图显示正常，`og:image` 为文章封面；
3. 桌面宽度下右侧目录吸顶，滚动时高亮跟随；
4. 点击目录项跳转到对应标题，标题不被 header 遮挡；
5. 移动宽度下目录折叠在正文上方，展开点击后自动收起；
6. 开启系统“减少动态效果”后，目录跳转不再平滑滚动；
7. 切换 EN / 中文，目录标题与 aria 标签切换；
8. 原有 Mermaid 图表、代码块复制按钮、Markdown 链接仍正常。

---

## 7. 踩坑与深度思考

### 7.1 为什么不让页面直接引用 imglink.ai 的 URL

看起来最省事的做法是直接把 `https://imglink.ai/images?...` 写进 `coverImage`，但这有几个问题：

1. **首次请求慢**：大约 10 秒，列表页一次加载多张图会被拖慢；
2. **匿名限流**：连续请求容易 `429`，线上图片会间歇性加载失败；
3. **依赖外部服务**：生图服务的可用性会影响站点视觉；
4. **SEO / OG 抓取**：社交爬虫抓图时也可能遇到生成延迟。

所以最终选择“**生成时用 AI，运行时用本地**”：脚本负责生成与压缩，页面只引用本地 WebP。

### 7.2 AI 图片里的文字问题

AI 生图很容易在画面里塞入无意义或错误的英文。对博客封面来说，这些文字和文章主题无关时会很出戏。提示词里明确写 `no text` 能降低概率，但模型仍可能生成少量装饰性短句；如果恰好贴合主题（比如这张封面里的 “THE GENTLE FLOW OF CODE & BLOOMS”）可以接受，出现无关大段标题就调整 prompt 重新生成。后续如果重新生成，建议：

- 一张图一个主体，不要塞太多元素；
- 固定风格词 + 文章主题词；
- 避免让模型“写出”标题，标题交给 HTML 渲染。

### 7.3 `rehypeSanitize` 与标题 id 的顺序

如果把生成 id 的插件放在 sanitize 之前，可能出现 id 被清理或加前缀的问题。放在 sanitize 之后还有一个好处：sanitize 的输出已经是干净的 AST，我们不需要再考虑恶意 HTML。唯一要做的是确保 `extractText` 能正确提取标题里的行内代码、链接文本等。

### 7.4 中文标题 slug

如果直接用常见的 ASCII slug 规则，中文标题会被清空，全部变成 `section-1`、`section-2`，可读性和稳定性都很差。使用 Unicode 属性正则后，标题“验证方式”会生成 `验证方式`，既稳定又直观；重复时追加 `-2`。

### 7.5 滚动高亮的性能

监听 `scroll` 时如果每次都同步读取布局并 `setState`，在长文上会掉帧。这里做了三层优化：

- `requestAnimationFrame` 合并同一帧内的多次滚动；
- 只在 `activeId` 变化时更新状态；
- 用 `getBoundingClientRect()` 一次性判断，不额外查询 style。

### 7.6 移动端目录的取舍

移动端屏幕宽度有限，如果目录常驻会挤占正文。使用原生 `<details>` 的好处是：

- 无需引入状态管理；
- 天然支持键盘和屏幕阅读器；
- 折叠时不占用正文空间；
- 打开后点击条目自动收起，减少遮挡。

---

## 8. 可复用 SOP

以后新增一篇博客，按这个顺序做：

### Step 1：写 Markdown

- 放在 `src/data/posts/<slug>.md`；
- 用清晰的 `##` / `###` 组织结构，不要跳级；
- 标题尽量唯一，方便生成稳定锚点；
- frontmatter 填 `slug`、`title`、`description`、`date`、`tags`、`coverImage`。

### Step 2：生成封面

1. 在 `scripts/generate-blog-covers.mjs` 的 `COVERS` 数组里新增 `{ slug, prompt }`；
2. 保持风格词一致（手帐拼贴、暖棕桌面、樱花粉/余烬橙、奶油纸、no readable text）；
3. 运行：

```bash
pnpm generate-covers -- --only <slug>
```

4. 检查生成的 WebP：尺寸 1200×630、画面主题匹配、无明显乱码文字；不理想就调整 prompt 后重跑。匿名 key 遇到 `429` 时，等待一段时间或配置 `IMGLINK_API_KEY`。

### Step 3：登记索引

在 `src/data/posts-index.json` 中加入：

```json
{
  "slug": "<slug>",
  "title": "...",
  "titleEn": "...",
  "description": "...",
  "descriptionEn": "...",
  "date": "2026-12-20",
  "tags": ["..."],
  "coverImage": "/blog-covers/<slug>.webp",
  "filePath": "posts/<slug>.md"
}
```

封面路径必须是 `/blog-covers/...` 这样的站内公开路径。

### Step 4：验证

```bash
pnpm exec biome check
pnpm exec tsc --noEmit
pnpm build
pnpm preview --port 4173
```

逐项检查：

- [ ] 列表卡片显示封面；
- [ ] 详情页显示头图和 TOC；
- [ ] 目录层级正确（h2 / h3 缩进）；
- [ ] 滚动高亮跟随当前章节；
- [ ] 点击目录跳转位置正确；
- [ ] 移动端折叠目录正常；
- [ ] 中英文切换后目录标签正确；
- [ ] 页面 `og:image` 指向新封面；
- [ ] 减少动态效果模式下不会强制平滑滚动。

### Step 5：内容维护约定

- 封面文件统一命名 `<slug>.webp`；
- 不直接把 imglink.ai 的临时 URL 写进索引；
- 修改标题后注意旧锚点可能变化（如果需要长期分享锚点，应避免频繁改标题）；
- 如果未来文章出现 h4 也需要进目录，只需调整 `rehypeToc` 和 `TocItem.level`，同时考虑目录密度。

---

## 9. 未来还能怎么升级

这次只做了“封面 + 目录”，后续还可以沿着同样的思路继续迭代：

1. **阅读进度**：在桌面目录顶部加一条阅读进度线；
2. **分享锚点**：点击目录时同步更新 URL hash，同时保证不触发 Router 滚动恢复；
3. **阅读时长**：在解析阶段按字符数 / 标题数估算阅读时间；
4. **封面自动化**：CI 中根据 frontmatter 自动生成或校验封面尺寸；
5. **更多文章**：列表页增加按标签筛选，配合 URL search 和滚动恢复；
6. **多语言封面**：如果未来英文站点内容独立，可以为英文版生成不同提示词的封面；
7. **图片托管**：接入 ImageKit 后，把本地封面迁移到 CDN，并保留相同的路径约定。

---

## 10. 总结

这次升级没有引入新的框架，也没有改变内容生产方式，只是把两件小事做完整：

- **封面图**：用 imglink.ai 生成统一风格的图片，但落地成本地 WebP，保证线上快速、稳定、可控；列表、详情、OG 共用一份 `coverImage` 数据。
- **TOC**：把目录生成放在服务端 Markdown 解析阶段，标题 id 稳定、可访问、可高亮；桌面粘性侧栏 + 移动端折叠，不破坏原有的 sanitize、Mermaid 和代码块增强。

对内容型站点来说，很多体验提升并不需要大改架构，关键是**把“数据从哪里来、在哪个阶段处理、运行时依赖什么”想清楚**。
