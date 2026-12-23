export const WRITING_GUIDE_VERSION = "2026-12-24";

export interface ArticleWritingPromptInput {
	topic?: string;
	date?: string;
	slug?: string;
}

export interface ArticleWritingPromptResult {
	version: string;
	topic: string;
	prompt: string;
	frontmatterTemplate: string;
	checklist: string[];
	workflow: string[];
}

/**
 * DAM 博客文章写作提示词：把过往文章的真实要求固化成可复用的 MCP 工具输出。
 * 纯字符串模板，不依赖服务端环境，方便 MCP 与后续 UI 共用。
 */
export function buildArticleWritingPrompt(
	input: ArticleWritingPromptInput = {},
): ArticleWritingPromptResult {
	const date = input.date || new Date().toISOString().slice(0, 10);
	const topic = input.topic?.trim() || "请根据我的主题填写：<文章主题>";
	const slug = input.slug?.trim() || "<kebab-case-slug>";
	const frontmatterTemplate = [
		"---",
		`slug: ${slug}`,
		'title: "文章标题（结论先行，适合搜索与分享）"',
		'description: "一句话摘要，说明本文解决什么问题、用了什么方案、得到什么结果"',
		`date: ${date}`,
		"tags: [tag1, tag2, tag3]",
		"coverImage: dam-blog-covers/<slug>/<cover-file>.webp",
		"---",
	].join("\n");

	const prompt = [
		"你正在为 DAM（luhanxin 的个人开发枢纽，TanStack Start + PostgreSQL + Redis + MongoDB + ImageKit + Vercel）撰写一篇中文技术博客文章。",
		"",
		`本次主题：${topic}`,
		`建议 slug：${slug}`,
		`发布日期：${date}`,
		"",
		"## 一、文章定位与风格",
		"- 面向真实工程实践：基于仓库中的真实代码、真实路径、真实数据与真实踩坑，不编造未验证的结果。",
		"- 结论先行：开头用 3-5 条要点说明「做了什么、为什么、结果如何」，再进入正文。",
		"- 用 STAR 法则贯穿：Situation / Task / Action / Result 总览表 + 文末详细复盘。",
		"- 用 Context 四问贯穿方案说明：每个关键设计都要回答「1. 明白自己要做什么、2. 明白自己为什么做、3. 清楚上下游信息么、4. 需要做到什么程度」，可直接落在 `## Context 四问` 表与对应章节里。",
		"- 区分 STAR / SOP / Context 四问：STAR 用于复盘，SOP 用于执行与验收，Context 四问用于方案评审和对齐；不要只写空泛口号。",
		"- 不要写成空泛的教程或营销文案；每一节都要能落到 DAM 的项目背景与具体实现。",
		"",
		"## 二、必须包含的内容结构",
		"1. 标题 + 导语：问题背景、本文范围、结论摘要。",
		"2. `## STAR 总览`：Markdown 表格，包含 Situation / Task / Action / Result 四行。",
		"3. `## Context 四问`：Markdown 表格，列为 `设计决策 | 做什么 | 为什么 | 上下游 | 做到什么程度`，至少覆盖 3 个关键决策，并在正文中展开上下游调用链、职责边界和不做什么。",
		"4. 问题复盘：旧实现是什么、为什么出问题、如何发现（日志 / 数据库记录 / 测试数据）。",
		"5. 多个方案对比：对每个业务问题至少给出 2-4 个候选方案，用表格对比优缺点，明确最终采用哪个以及为什么。",
		"6. 最终方案与核心代码：贴真实或与仓库一致的 TypeScript / Prisma / TSX 代码块，标出文件路径与关键函数名。",
		"7. 核心原理 / 算法：解释排序、缓存、幂等、并发、状态机等关键机制，必要时给出伪代码、流程图或数据流。",
		"8. 历史兼容与降级：旧数据、旧缓存、旧 API、旧 MCP 客户端如何兼容；失败时如何降级。",
		"9. 验证结果：列出实际执行的命令、测试场景、预期与实际结果（可引用真实数据）。",
		"10. SOP / 检查清单：上线前检查、验收清单、常见故障排查表、回滚方式。",
		"11. `## STAR 复盘`：详细展开 Situation / Task / Action / Result，并回扣 Context 四问里的目标、上下游和边界。",
		"12. 结语：总结可复用原则，并说明本文是否通过 MCP 发布/上传封面。",
		"",
		"## 三、质量硬要求",
		"- 代码一定要多且真实：至少 6-12 个代码块，优先贴仓库真实实现与关键片段，不要只写伪代码。",
		"- 每个业务问题必须给出多个方案对比表，最后明确「为什么采用这个」。",
		"- 表格与代码块配合：方案对比、兼容矩阵、缓存失效矩阵、SOP 检查清单。",
		"- Context 四问不能只出现在表格里：正文每个关键设计至少用「做什么 / 为什么 / 上下游 / 做到什么程度」四句话展开一次，避免只写背景故事。",
		"- 明确区分「已实现」与「规划/分析」，不要把未实现的功能写成已上线；设计稿必须写明当前未改代码，并给出迁移与回滚 SOP。",
		"- 涉及 Redis / PostgreSQL / MongoDB / ImageKit 时，讲清各自职责、缓存 key、失效时机与降级策略。",
		"- 架构 / 目录重构 / 服务接入类文章必须讲清：入口层（Web / REST API / MCP）如何共享 application service、模块边界、契约与 Actor、失败降级，以及新服务（例如 MQ）的接入步骤和联动链路；MQ 要区分「远程 MCP 工具」与「站内 outbox 事件总线」。",
		"- 不要泄露任何密钥、Token 或真实用户隐私；示例中用占位符。",
		"- 中文表达清晰，标题层级规范（## / ###），不要出现大段重复空话。",
		"- 文章建议篇幅充分（通常 600+ 行 Markdown 或 8000+ 字），以讲清楚问题和代码为准。",
		"",
		"## 四、Frontmatter 模板（必须合法 YAML）",
		"```yaml",
		frontmatterTemplate,
		"```",
		"",
		"## 五、推荐发布流程（使用 dam-blog MCP）",
		"1. 如需更新已有文章：先调用 `get_post` 读取当前内容，再用 `update_post` 只传需要修改的字段，并带唯一 `idempotencyKey`。",
		"2. 生成封面：调用 `generate_post_cover`（传 `slug`，自动沿用文章标题 / 摘要 / 标签 / 正文 / coverPrompt，默认生成并上传到 ImageKit `/dam-blog-covers/<slug>`，返回 `coverImage` 路径与 CDN URL；`upload=false` 可预览 dataUrl；`attachToPost=true` 可直接写回已有文章封面）。只有需要上传自有图片时才使用 `upload_media`。",
		"3. 发布文章：调用 `publish_markdown`，传入完整 Markdown（含 frontmatter），`status` 默认 `published`，并带唯一 `idempotencyKey`。",
		"4. 发布后调用 `get_post` 校验标题、状态、版本、封面 URL 与内容长度。",
		"5. 如需分享：调用 `create_post_share_link` 获取文章限时分享链接（默认 10 位未登录访客、7 天有效），并带 `idempotencyKey`。",
		"6. 写操作失败重试时复用同一个 `idempotencyKey` 与完全相同的参数；新操作换新 key。",
		"",
		"## 六、可参考的站内文章风格",
		"- `mcp-tool-protocol-design-star`：多方案对比 + 代码 + STAR。",
		"- `blog-publish-idempotency-content-addressed-star`：幂等与内容寻址。",
		"- `dam-mq-architecture-analysis-star-sop`：架构分析 + SOP + 选型对比。",
		"- `blog-search-local-refresh-relevance-hot-words-star`：问题复盘 + 实现原理 + SOP。",
		"- `dam-modular-architecture-api-mcp-service-integration`：目录分层 + Context 四问 + API/MCP 套壳 + MQ 接入与联动。",
		"",
		"现在请基于以上要求开始撰写完整文章，输出可直接用于 `publish_markdown` 的 Markdown 正文（包含 YAML frontmatter）。",
	].join("\n");

	return {
		version: WRITING_GUIDE_VERSION,
		topic,
		prompt,
		frontmatterTemplate,
		checklist: [
			"frontmatter 含 slug/title/description/date/tags，日期 YYYY-MM-DD，slug 为 kebab-case",
			"开头结论先行，包含 STAR 总览表",
			"包含 Context 四问表：做什么 / 为什么 / 上下游 / 做到什么程度",
			"每个业务问题有多个方案对比 + 最终选择理由",
			"包含真实代码块（至少 6-12 个）与文件路径",
			"讲清 Redis / PostgreSQL / MongoDB / 缓存 / 降级",
			"架构类文章写清入口分层、application service、新服务接入与联动方式",
			"包含验证结果、SOP / 检查清单与 STAR 详细复盘",
			"不编造未实现功能，不泄露密钥/Token",
		],
		workflow: [
			"get_post（更新已有文章时先读取）",
			"generate_post_cover（生成并上传封面到 /dam-blog-covers/<slug>）",
			"publish_markdown（发布完整 Markdown，带 idempotencyKey）",
			"get_post（校验发布结果）",
			"create_post_share_link（需要分享时生成限时链接）",
		],
	};
}
