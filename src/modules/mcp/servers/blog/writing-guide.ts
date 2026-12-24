export const WRITING_GUIDE_VERSION = "2026-12-25.1";

export type ArticleWritingStyle = "blog" | "deep";

export interface ArticleWritingPromptInput {
	topic?: string;
	date?: string;
	slug?: string;
	project?: string;
	/** 文章风格：blog=读者友好博客，deep=深度复盘（默认，保持向后兼容） */
	style?: ArticleWritingStyle;
}

export interface ArticleWritingPromptResult {
	version: string;
	style: ArticleWritingStyle;
	topic: string;
	prompt: string;
	frontmatterTemplate: string;
	checklist: string[];
	workflow: string[];
}

const PUBLISH_WORKFLOW = [
	"1. 如需更新已有文章：先调用 `get_post` 读取当前内容，再用 `update_post` 只传需要修改的字段，并带唯一 `idempotencyKey`。",
	"2. 生成封面：调用 `generate_post_cover`（传 `slug`，自动沿用文章标题 / 摘要 / 标签 / 正文 / coverPrompt，默认生成并上传到 ImageKit `/dam-blog-covers/<slug>`，返回 `coverImage` 路径与 CDN URL；`upload=false` 可预览 dataUrl；`attachToPost=true` 可直接写回已有文章封面）。只有需要上传自有图片时才使用 `upload_media`。",
	"3. 发布文章：调用 `publish_markdown`，传入完整 Markdown（含 frontmatter），`status` 默认 `published`，并带唯一 `idempotencyKey`。",
	"4. 发布后调用 `get_post` 校验标题、状态、版本、封面 URL 与内容长度。",
	"5. 如需分享：调用 `create_post_share_link` 获取文章限时分享链接（默认 10 位未登录访客、7 天有效），并带 `idempotencyKey`。",
	"6. 写操作失败重试时复用同一个 `idempotencyKey` 与完全相同的参数；新操作换新 key。",
];

const DEEP_PROMPT_SECTIONS = [
	"## 一、文章定位与风格",
	"- 面向真实工程实践：基于仓库中的真实代码、真实路径、真实数据与真实踩坑，不编造未验证的结果。",
	"- 结论先行：开头用 3-5 条要点说明「做了什么、为什么、结果如何」，再进入正文。",
	"- 用 STAR 法则贯穿：Situation / Task / Action / Result 总览表 + 文末详细复盘。",
	"- 用 Context 四问贯穿方案说明：每个关键设计都要回答「1. 明白自己要做什么、2. 明白自己为什么做、3. 清楚上下游信息么、4. 需要做到什么程度」，可直接落在 `## Context 四问` 表与对应章节里。",
	"- 区分 STAR / SOP / Context 四问：STAR 用于复盘，SOP 用于执行与验收，Context 四问用于方案评审和对齐；不要只写空泛口号。",
	"- 最终必须形成完整叙述逻辑：把「背景 → 判断 → 方案取舍 → 实施 → 验证 → 问题复盘 → 可复用结论」串成因果链，并在结尾用总结性话术收束，能直接用于真实项目复盘、团队分享或面试讲述。",
	"- 不要写成空泛的教程或营销文案；每一节都要能落到当前项目的真实背景与具体实现。",
	"",
	"## 二、必须包含的内容结构",
	"1. 标题 + 导语：问题背景、本文范围、结论摘要，并给出全文叙述路线。",
	"2. `## STAR 总览`：Markdown 表格，包含 Situation / Task / Action / Result 四行。",
	"3. `## Context 四问`：Markdown 表格，列为 `设计决策 | 做什么 | 为什么 | 上下游 | 做到什么程度`，至少覆盖 3 个关键决策，并在正文中展开上下游调用链、职责边界和不做什么。",
	"4. 问题复盘：旧实现是什么、为什么出问题、如何发现（日志 / 数据库记录 / 测试数据）。",
	"5. 多个方案对比：对每个业务问题至少给出 2-4 个候选方案，用表格对比优缺点，明确最终采用哪个以及为什么。",
	"6. 最终方案与核心代码：贴真实或与仓库一致的代码块（语言与项目技术栈一致，例如 TypeScript / TSX / Prisma / SQL / YAML 等），标出文件路径与关键函数名。",
	"7. 核心原理 / 算法：解释排序、缓存、幂等、并发、状态机等关键机制，必要时给出伪代码、流程图或数据流。",
	"8. 历史兼容与降级：旧数据、旧缓存、旧 API、旧 MCP 客户端如何兼容；失败时如何降级。",
	"9. 验证结果：列出实际执行的命令、测试场景、预期与实际结果（可引用真实数据）。",
	"10. 结论与边界：方案对比后给出明确结论、取舍依据与适用边界。",
	"11. `## STAR 复盘`：详细展开 Situation / Task / Action / Result，并回扣 Context 四问里的目标、上下游和边界。",
	"12. `## 全流程总结与最终复盘`：必须包含以下小节（标题可微调）：",
	"    - `### 一句话总览`：用 2-3 句话讲清起点、关键动作与最终结果。",
	"    - `### 问题与解决链路`：Markdown 表格，列为 `问题现象 | 根因 | 处理动作 | 验证方式 | 遗留/后续`，覆盖本文出现的全部关键问题。",
	"    - `### 方案演进与取舍`：旧实现 → 候选方案 → 最终方案 → 选择依据 → 放弃方案的原因。",
	"    - `### 可复用原则`：3-5 条能从当前真实项目迁移到其他项目的判断原则，每条说明适用场景与边界。",
	"    - `### 适用边界与未决问题`：说明这套结论在什么条件下成立、哪些部分尚未验证或仍属预设，区分已落地与规划中的部分。",
	"    - `### 收束话术`：用 1-2 段完整的总结性叙述收束全文，回扣 STAR 与 Context 四问，给出明确结论与适用边界，不写行动建议，不空泛抒情。",
	"13. 结语：补充发布/封面状态，并给出全文最终落点。",
	"",
	"## 三、质量硬要求",
	"- 代码一定要多且真实：至少 6-12 个代码块，优先贴仓库真实实现与关键片段，不要只写伪代码。",
	"- 每个业务问题必须给出多个方案对比表，最后明确「为什么采用这个」。",
	"- 表格与代码块配合：方案对比、兼容矩阵、缓存失效矩阵、结论与边界。",
	"- Context 四问不能只出现在表格里：正文每个关键设计至少用「做什么 / 为什么 / 上下游 / 做到什么程度」四句话展开一次，避免只写背景故事。",
	"- 最终总结必须写成完整叙述而不是要点堆砌：至少具备「起点—问题—动作—结果—原则」五段因果链，能独立成篇讲给他人听；禁止复读前文标题或写空泛鸡汤。",
	"- 「问题与解决链路」不能只报喜不报忧：真实项目中遇到的问题要写清现象、根因、处理动作、验证方式与遗留项；未解决项明确标注。",
	"- 「可复用原则」与「适用边界与未决问题」必须绑定当前项目的具体场景，说明结论成立的条件与边界，不写脱离项目的泛泛方法论，也不写行动建议。",
	"- 明确区分「已实现」与「规划/分析」，不要把未实现的功能写成已上线；设计稿必须写明当前未改代码，并说明方案取舍与边界。",
	"- 文章只负责方案对比与结论推导：不写建议、下一步计划、实施路线图、上线前检查清单、验收清单、常见故障排查表或回滚清单；可以写结论、取舍依据与适用边界。",
	"- 涉及数据库 / 缓存 / 对象存储 / 第三方服务时（例如 Redis / PostgreSQL / MongoDB / ImageKit 等，按项目实际技术栈），讲清各自职责、缓存 key、失效时机与降级策略。",
	"- 架构 / 目录重构 / 服务接入类文章必须讲清：入口层（Web / REST API / MCP）如何共享 application service、模块边界、契约与 Actor、失败降级，以及新服务（例如 MQ）的接入步骤和联动链路；MQ 要区分「远程 MCP 工具」与「站内 outbox 事件总线」。",
	"- 不要泄露任何密钥、Token 或真实用户隐私；示例中用占位符。",
	"- 中文表达清晰，标题层级规范（## / ###），不要出现大段重复空话。",
	"- 文章建议篇幅充分（通常 600+ 行 Markdown 或 8000+ 字），以讲清楚问题和代码为准。",
];

const BLOG_PROMPT_SECTIONS = [
	"## 一、角色与读者",
	"- 你是一个真实项目的亲历者，在个人技术博客写文章给同行看，不是写答辩材料、项目汇报或周报。",
	"- 读者懂 TypeScript / SQL 基础，但没有参与过这个项目。你的任务是把问题、判断和取舍讲清楚，让读者第一次读就能跟上思路。",
	"- 允许使用第一人称、短句、类比和真实转折，比如「我一开始也以为……后来才发现……」。",
	"",
	"## 二、叙事主线（只走一条线）",
	"1. 用具体问题开场：发生了什么、当时怎么发现的；",
	"2. 讲清为什么旧做法不行：不要先堆概念，先把问题拆开；",
	"3. 用人话讲核心原理：关键术语第一次出现先用一句白话解释，再给技术定义；",
	"4. 交代方案取舍：只对关键决策做对比，说清为什么选它、放弃了什么；",
	"5. 带读者读关键代码：3-6 个真实代码片段（含文件路径与关键函数名），每段说明解决什么问题、重点看哪几行、删掉会怎样；",
	"6. 讲最容易出错的地方：如幂等、重试、崩溃窗口、并发、调度限制，用时间线或具体场景展开；",
	"7. 给出验证结果：实际执行过的命令、测试场景与预期 / 实际结果；",
	"8. 每个关键决策都落在明确的对比结论上：选了什么、放弃了什么、代价和适用边界是什么；",
	"9. 用 1-2 段自然收尾，回扣问题与结论，不重复前文，也不附加行动建议。",
	"",
	"## 三、必须保留的关键要素（不要用固定栏目硬套）",
	"- 真实项目背景与问题现场：旧实现是什么、为什么出问题、如何发现（日志 / 数据库记录 / 测试数据）；",
	"- 关键方案对比：至少对 1-2 个核心决策给出候选方案、优缺点、最终结论与适用边界；",
	"- 核心原理与真实代码：基于仓库中的真实实现，不编造未验证的结果；",
	"- 原理与边界：涉及数据库 / 缓存 / 对象存储 / 第三方服务时，按项目实际技术栈讲清职责、关键 key、失效时机和降级策略；涉及异步 / 并发时讲清幂等、重试或状态机；",
	"- 验证结果：列出实际执行的命令与真实结果；",
	"- 明确结论：只做问题与方案的对比，给出取舍、代价与适用边界；",
	"- 不写行动建议：不出现「建议」「下一步」「分阶段落地」「实施路线图」「上线前检查清单」「验收清单」「常见故障排查表」「回滚方式」等段落或表格；",
	"- 明确区分「已实现」与「规划/分析」，未实现的功能不要写成已上线；",
	"- 架构、目录重构或服务接入类文章仍要讲清入口层（Web / REST API / MCP）如何共享 application service、模块边界、契约与 Actor、失败降级，以及新服务接入步骤和联动链路；MQ 要区分「远程 MCP 工具」与「站内 outbox 事件总线」。",
	"",
	"## 四、风格与可读性",
	"- 标题优先使用问题式或场景式，让读者一眼知道这篇文章要解决什么；",
	"- 开头用一小段话交代背景、结论和阅读路线，不要输出 TL;DR / STAR 总览 / Context 四问等模板栏目；",
	"- STAR、Context 四问、SOP 只作为你的内部构思和自检框架，不要把它们全部变成正文章节；同一结论不要重复总结；",
	"- 段落以自然叙述为主，每段 2-4 句；列表只用于步骤或并列要点，避免整篇 bullet 堆叠；",
	"- 全文最多 2-3 张表（例如方案对比、取舍对照），其余内容用段落和短列表讲清楚；",
	"- 代码块只保留支撑论点的关键片段，通常 3-6 个即可；每个代码块前后都要有讲解，不要整段粘贴文件；",
	"- 中文表达自然、清晰，少用加粗和大词；避免「赋能 / 闭环 / 抓手 / 可解释可验证可演进」等空泛词；",
	"- 篇幅通常 2500-5000 字（约 200-400 行 Markdown），以讲清楚为准，不要为了凑字数重复总结；",
	"- 不要泄露任何密钥、Token 或真实用户隐私；示例中用占位符。",
	"",
	"## 五、写完自检",
	"- 第一次读文章的同行，能不能在 5 分钟内复述：问题是什么、为什么旧方案不行、新方案怎么工作、关键坑在哪里？",
	"- 有没有未解释就使用的术语？有没有重复三遍的结论？有没有把内部框架名当成卖点？",
	"- 每个代码块是否都说明了「看哪里、为什么」？每张表是否都不可替代？",
	"- 有没有出现建议、下一步、实施路线图、上线 / 验收 / 排查 / 回滚清单？有就删掉，改成结论与边界。",
];

const DEEP_REFERENCES = [
	"## 六、可参考的站内文章风格",
	"以下文章仅用于参考章节组织与论证方式，不要把它们的内容或 DAM 背景套用到其他项目。",
	"- `mcp-tool-protocol-design-star`：多方案对比 + 代码 + STAR。",
	"- `blog-publish-idempotency-content-addressed-star`：幂等与内容寻址。",
	"- `dam-mq-architecture-analysis-star-sop`：架构分析 + SOP + 选型对比。",
	"- `blog-search-local-refresh-relevance-hot-words-star`：问题复盘 + 实现原理 + SOP。",
	"- `dam-modular-architecture-api-mcp-service-integration`：目录分层 + Context 四问 + API/MCP 套壳 + MQ 接入与联动。",
];

const BLOG_REFERENCES = [
	"## 八、可参考的站内文章风格",
	"以下文章用于参考叙事节奏与问题拆解方式，不要照搬内容或强行套用 DAM 背景。",
	"- `api-rate-limiting-in-practice`：问题开场 + 原理讲解 + 分层方案 + 工程实践。",
	"- `blog-search-local-refresh-relevance-hot-words-star`：真实问题复盘 + 实现原理 + 踩坑。",
	"- `blog-publish-idempotency-content-addressed-star`：幂等与内容寻址的问题拆解。",
];

const DEEP_CHECKLIST = [
	"frontmatter 含 slug/title/description/date/tags，日期 YYYY-MM-DD，slug 为 kebab-case",
	"开头结论先行，包含 STAR 总览表",
	"包含 Context 四问表：做什么 / 为什么 / 上下游 / 做到什么程度",
	"每个业务问题有多个方案对比 + 最终选择理由",
	"包含真实代码块（至少 6-12 个）与文件路径",
	"按项目实际技术栈讲清数据库 / 缓存 / 存储 / 降级",
	"架构类文章写清入口分层、application service、新服务接入与联动方式",
	"包含验证结果与 STAR 详细复盘",
	"包含「全流程总结与最终复盘」：一句话总览、问题与解决链路、方案演进与取舍、可复用原则、适用边界与未决问题、收束话术",
	"只做方案对比与结论，不写建议、下一步、实施路线图、上线/验收/排查/回滚清单",
	"结尾有完整叙述逻辑的总结性话术，能独立讲清背景—问题—动作—结果—原则",
	"不编造未实现功能，不泄露密钥/Token",
];

const BLOG_CHECKLIST = [
	"frontmatter 含 slug/title/description/date/tags，日期 YYYY-MM-DD，slug 为 kebab-case",
	"开头用具体问题切入，交代背景、结论与阅读路线，不使用 TL;DR / STAR 总览等模板栏目",
	"关键术语第一次出现先用白话解释，没有未定义缩写",
	"保留关键要素：问题现场、方案对比、核心原理、真实代码、失败降级、验证结果、明确结论与适用边界",
	"只做对比与结论：不出现建议、下一步、实施路线图、上线/验收/排查/回滚清单",
	"真实代码 3-6 个关键片段，含文件路径与关键函数名，每个片段前后都有讲解",
	"全文最多 2-3 张表，不重复总结，不强制出现 Context 四问 / STAR 复盘 / 全流程总结",
	"按项目实际技术栈讲清数据库 / 缓存 / 存储 / 降级与关键 key",
	"架构类文章写清入口分层、application service、新服务接入与联动方式",
	"明确区分已实现与规划/分析，不编造未验证结果，不泄露密钥/Token",
	"篇幅通常 2500-5000 字，以讲清楚问题为准",
];

/**
 * 博客文章写作提示词：把真实工程文章的写作规范固化成可复用的 MCP 工具输出。
 * 支持 blog（读者友好）与 deep（深度复盘）两种风格，不绑定具体项目；
 * 纯字符串模板，不依赖服务端环境，方便 MCP 与后续 UI 共用。
 */
export function buildArticleWritingPrompt(
	input: ArticleWritingPromptInput = {},
): ArticleWritingPromptResult {
	const date = input.date || new Date().toISOString().slice(0, 10);
	const topic = input.topic?.trim() || "请根据我的主题填写：<文章主题>";
	const slug = input.slug?.trim() || "<kebab-case-slug>";
	const style: ArticleWritingStyle = input.style ?? "deep";
	const project =
		input.project?.trim() ||
		"以本次主题所对应的真实项目为准（未指定时不绑定 DAM，不强行套用其技术栈或业务语境）";
	const frontmatterTemplate = [
		"---",
		`slug: ${slug}`,
		'title: "文章标题（结论先行，适合搜索与分享）"',
		'description: "用 2-3 句话说明文章要解决的问题、核心思路或结论，用于列表、SEO 与社交分享"',
		`date: ${date}`,
		"tags: [tag1, tag2, tag3]",
		"coverImage: dam-blog-covers/<slug>/<cover-file>.webp",
		"---",
	].join("\n");

	const header = [
		"你正在撰写一篇中文技术博客文章（发布在个人技术博客）。",
		"",
		`本次主题：${topic}`,
		`建议 slug：${slug}`,
		`发布日期：${date}`,
		`文章风格：${style === "blog" ? "blog（读者友好博客）" : "deep（深度复盘）"}`,
		`项目背景：${project}`,
		"",
		"项目背景以本次主题所对应的真实项目为准：可以是 DAM，也可以是其他项目。不要默认套用 DAM 的技术栈或业务语境；若主题没有提供足够的项目信息，只使用能确认的上下文，不要编造。",
		"",
	];

	const isBlog = style === "blog";
	const styleSections = isBlog ? BLOG_PROMPT_SECTIONS : DEEP_PROMPT_SECTIONS;
	const frontmatterSection = isBlog
		? ["## 六、Frontmatter 模板（必须合法 YAML）"]
		: ["## 四、Frontmatter 模板（必须合法 YAML）"];
	const workflowSection = isBlog
		? ["## 七、推荐发布流程（使用 dam-blog MCP）"]
		: ["## 五、推荐发布流程（使用 dam-blog MCP）"];

	const prompt = [
		...header,
		...styleSections,
		"",
		...frontmatterSection,
		"```yaml",
		frontmatterTemplate,
		"```",
		"",
		...workflowSection,
		...PUBLISH_WORKFLOW,
		"",
		...(isBlog ? BLOG_REFERENCES : DEEP_REFERENCES),
		"",
		"现在请基于以上要求开始撰写完整文章，输出可直接用于 `publish_markdown` 的 Markdown 正文（包含 YAML frontmatter）。",
	].join("\n");

	return {
		version: WRITING_GUIDE_VERSION,
		style,
		topic,
		prompt,
		frontmatterTemplate,
		checklist: isBlog ? BLOG_CHECKLIST : DEEP_CHECKLIST,
		workflow: [
			"get_post（更新已有文章时先读取）",
			"generate_post_cover（生成并上传封面到 /dam-blog-covers/<slug>）",
			"publish_markdown（发布完整 Markdown，带 idempotencyKey）",
			"get_post（校验发布结果）",
			"create_post_share_link（需要分享时生成限时链接）",
		],
	};
}
