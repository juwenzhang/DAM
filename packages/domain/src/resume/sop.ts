import type { ResumeLocale } from "./ats";
import type { ResumeAudience, ResumeSectionId } from "./resume";

export const RESUME_AUDIENCE_LABELS: Record<
	ResumeLocale,
	Record<ResumeAudience, string>
> = {
	"zh-CN": { campus: "校招", experienced: "社招" },
	en: { campus: "Campus", experienced: "Experienced" },
};

export interface ResumeAudienceGuide {
	audience: ResumeAudience;
	label: string;
	positioning: string;
	/** 建议的章节优先级（越靠前越先展示） */
	priorityOrder: ResumeSectionId[];
	focus: string[];
	avoid: string[];
	pageTarget: string;
}

export interface ResumeSectionGuide {
	sectionId: ResumeSectionId;
	audience: ResumeAudience;
	goal: string;
	steps: string[];
	exampleTitle: string;
	exampleMarkdown: string;
	checklist: string[];
}

const AUDIENCE_GUIDES: Record<
	ResumeLocale,
	Record<ResumeAudience, Omit<ResumeAudienceGuide, "audience" | "label">>
> = {
	"zh-CN": {
		campus: {
			positioning:
				"校招看「潜力 + 基础 + 可塑性」：用实习、项目、竞赛与学业证明你能快速上手，不要求有完整全职履历。",
			priorityOrder: [
				"basic",
				"education",
				"internship",
				"projects",
				"skills",
				"summary",
				"experience",
			],
			focus: [
				"教育背景、毕业时间与 GPA / 排名前置，HR 第一眼就能确认应届身份",
				"实习经历优先于项目，按「业务上下文 + 我做的事 + 量化结果」写",
				"项目突出技术选型、个人职责边界与可演示成果，避免只写课程作业名称",
				"关键词对齐校招 JD：技术栈、实习岗位、竞赛 / 开源 / 论文",
			],
			avoid: [
				"不要把「熟练掌握」堆满一页却不给证据",
				"不要把团队成果写成个人成果，也不要虚构上线指标",
				"不要为了凑篇幅加入无关兼职与社团流水账",
			],
			pageTarget: "控制在 1 页，QQ / 微信可放联系方式，字号不小于 9pt",
		},
		experienced: {
			positioning:
				"社招看「业务影响 + 能力迁移 + 确定性交付」：用全职经历、规模指标与技术决策证明你能独立解决岗位问题。",
			priorityOrder: [
				"basic",
				"summary",
				"experience",
				"projects",
				"skills",
				"internship",
				"education",
			],
			focus: [
				"个人简介 2–3 行写清年限、领域、代表规模与求职方向",
				"全职经历按「背景/痛点 → 我的决策 → 落地结果（量化）」展开，近 3 段最详细",
				"突出职责边界、技术 / 架构权衡与跨团队协作，而非列举工具",
				"项目只保留与岗位强相关、能体现复杂度或业务价值的代表项目",
			],
			avoid: [
				"不要把每段经历写成岗位说明书，缺少结果与数字",
				"不要大篇幅保留十年前的实习与基础课程",
				"不要使用「负责日常维护」这类无法区分能力的模糊表述",
			],
			pageTarget: "1–2 页，超过 2 页需删减低相关信息；ATS 单栏优先",
		},
	},
	en: {
		campus: {
			positioning:
				"Campus hiring screens for potential, fundamentals and trainability: internships, projects and academic signal matter more than full-time tenure.",
			priorityOrder: [
				"basic",
				"education",
				"internship",
				"projects",
				"skills",
				"summary",
				"experience",
			],
			focus: [
				"Put education, graduation date and GPA/ranking near the top to signal new-grad eligibility",
				"Rank internships above projects; write context + your contribution + measurable outcome",
				"For projects, show technical trade-offs, your ownership and a demo or shipped artifact",
				"Mirror JD keywords: stack, internship role, competitions, open source or publications",
			],
			avoid: [
				"Do not list tools without evidence of using them",
				"Do not claim team outcomes as solo work or invent metrics",
				"Do not pad the page with unrelated part-time jobs",
			],
			pageTarget: "Keep it to 1 page; minimum 9pt body text",
		},
		experienced: {
			positioning:
				"Experienced hiring screens for business impact, transferable judgment and reliable delivery: lead with full-time roles, scale and decisions.",
			priorityOrder: [
				"basic",
				"summary",
				"experience",
				"projects",
				"skills",
				"internship",
				"education",
			],
			focus: [
				"Write a 2–3 line summary with years, domain, representative scale and target role",
				"Structure each role as problem → decision → quantified result; give the latest 3 roles the most space",
				"Show ownership boundaries, architectural trade-offs and cross-team influence, not just tool lists",
				"Keep only projects that reinforce the target role and show real complexity",
			],
			avoid: [
				"Do not write a job description without outcomes and numbers",
				"Do not give extended space to decade-old internships or coursework",
				"Do not use vague lines like 'responsible for daily maintenance'",
			],
			pageTarget:
				"1–2 pages; trim anything beyond 2 pages; prefer the single-column ATS layout",
		},
	},
};

type SectionGuideContent = Omit<
	ResumeSectionGuide,
	"sectionId" | "audience" | "label"
>;

const SECTION_GUIDES: Record<
	ResumeLocale,
	Record<ResumeAudience, Record<ResumeSectionId, SectionGuideContent>>
> = {
	"zh-CN": {
		campus: {
			basic: {
				goal: "让 HR 在 5 秒内确认身份、应届身份与联系方式。",
				steps: [
					"姓名 + 求职方向写清楚，方向与目标岗位名称一致",
					"保留电话、邮箱、GitHub / 作品集，邮箱使用专业地址",
					"所在地写到城市即可，无需详细住址",
				],
				exampleTitle: "校招 · 基本信息",
				exampleMarkdown:
					"姓名：林知远\n求职方向：前端开发工程师（校招）\n所在地：上海\n电话：138-0000-0000\n邮箱：alex@example.com\n网站 / GitHub：github.com/alex",
				checklist: ["求职方向明确", "邮箱专业", "作品集可访问"],
			},
			summary: {
				goal: "用 2–3 行概括学校、方向、实习与最强证据。",
				steps: [
					"第一句交代学校 / 专业 / 毕业年份与应聘岗位",
					"第二句给出 1–2 段最相关的实习或项目",
					"第三句点出核心技术栈与目标，不写空泛自我评价",
				],
				exampleTitle: "校招 · 个人简介",
				exampleMarkdown:
					"计算机科学本科 2027 届，应聘前端开发工程师。曾在某业务团队实习 3 个月，负责 Vue 3 管理台组件与接口联调，页面首屏加载时间从 2.4s 降至 1.3s。熟悉 TypeScript、React、Node.js，关注工程化与可访问性。",
				checklist: ["写明应届身份", "有具体证据", "不超过 3 行"],
			},
			experience: {
				goal: "校招通常没有全职经历；如有正式工作 or 兼职技术岗，只保留与岗位强相关的一段。",
				steps: [
					"没有全职经历时可留空，把篇幅让给实习与项目",
					"若确有全职 / 技术兼职，按「公司 | 角色 | 时间」写清职责与结果",
					"每条要点以动词开头并带结果，避免日常事务罗列",
				],
				exampleTitle: "校招 · 工作经历（可选）",
				exampleMarkdown:
					"## 某科技公司 | 前端开发（兼职） | 2025.07 — 2025.09\n- 独立交付内部数据看板 6 个页面，复用 ECharts 封装统一图表组件，减少重复代码约 40%\n- 补充 Vitest 单元测试，核心表格组件覆盖率从 20% 提升至 78%",
				checklist: ["与岗位相关", "每条有结果", "篇幅不超过实习"],
			},
			internship: {
				goal: "校招最核心的板块：证明你能在新人期独立交付真实业务价值。",
				steps: [
					"标题写公司，副标题写岗位，时间精确到月",
					"每条要点用「上下文 + 行动 + 结果」：做了什么、怎么做的、指标变化",
					"优先写 2–4 条，突出技术栈与协作方式，避免写「协助」却无产出",
				],
				exampleTitle: "校招 · 实习经历",
				exampleMarkdown:
					"## 腾讯 | 全栈开发实习生 | 2026.02 — 2026.09\n- 基于 Vue + Node.js 参与内部工具前后端开发，独立交付配置页面与 12 个 REST 接口，支撑 3 个业务团队试用\n- 将 MCP 工具封装为统一调用层，减少重复鉴权与参数拼装代码约 300 行\n- 梳理工具调用链路的排障手册，定位并修复 5 类高频超时问题",
				checklist: ["时间精确到月", "每条含量化结果", "个人贡献可辨识"],
			},
			projects: {
				goal: "当实习不多时，用完整项目证明工程能力与独立思考。",
				steps: [
					"优先选可演示、有真实用户或完整技术闭环的项目",
					"写清个人负责的模块，而非把团队功能全算到自己头上",
					"给出可验证结果：性能数字、测试覆盖、部署链接或 star 数",
				],
				exampleTitle: "校招 · 项目经历",
				exampleMarkdown:
					"## 校园二手交易平台 | 全栈开发 | 2025.03 — 2025.06\n- 负责商品检索与即时聊天模块，使用 React + TypeScript + PostgreSQL 完成前后端实现\n- 通过 Redis 缓存热门商品与索引优化，列表接口 P95 从 480ms 降至 120ms\n- 编写 CI 流程与 42 个集成测试，部署到校园服务器供 600+ 学生使用",
				checklist: ["说明个人职责", "有可验证结果", "附仓库或演示链接"],
			},
			education: {
				goal: "明确学校、专业、学历与毕业时间，必要时补 GPA / 排名 / 竞赛。",
				steps: [
					"校招把教育经历放到靠前位置，写明预计毕业年月",
					"GPA 排名前 30% 或奖学金、竞赛获奖可以补在详情行",
					"主修课程只在与岗位强相关时列出 3–5 门",
				],
				exampleTitle: "校招 · 教育经历",
				exampleMarkdown:
					"## 某大学 | 计算机科学与技术 · 本科 | 2023.09 — 2027.06\n- GPA 3.7/4.0（专业前 15%），连续两年获校级奖学金\n- 主修：数据结构、操作系统、数据库系统、计算机网络",
				checklist: ["写明毕业年月", "优势指标前置", "课程精简"],
			},
			skills: {
				goal: "让关键词检索命中，同时给出熟练度证据分组。",
				steps: [
					"按「语言 / 框架 / 数据与工具 / 工程实践」分组，别只堆一串词",
					"只写简历正文里出现过的真实技术，避免面试被追问穿帮",
					"关键词模式用于快速对齐 JD，分组详述模式用于展示层次",
				],
				exampleTitle: "校招 · 专业技能",
				exampleMarkdown:
					"- 编程语言：TypeScript、JavaScript、Python、SQL\n- 前端框架：React、Vue 3、Tailwind CSS\n- 后端与数据：Node.js、PostgreSQL、Redis\n- 工程实践：Vitest、GitHub Actions、Docker 基础",
				checklist: ["与正文一致", "分组清晰", "覆盖 JD 关键词"],
			},
		},
		experienced: {
			basic: {
				goal: "快速给出身份、工作年限方向、联系渠道与可访问的作品集。",
				steps: [
					"求职方向写目标岗位与年限定位，如「高级前端工程师」",
					"电话、邮箱必备，GitHub / 个人站可放，但不要放容易被过滤的符号",
					"所在地写到城市，方便 HR 判断匹配与到岗安排",
				],
				exampleTitle: "社招 · 基本信息",
				exampleMarkdown:
					"姓名：林知远\n求职方向：高级全栈工程师\n所在地：上海\n电话：138-0000-0000\n邮箱：alex@example.com\n网站 / GitHub：github.com/alex",
				checklist: ["定位清晰", "联系方式完整", "无装饰符号"],
			},
			summary: {
				goal: "3 行内给出年限、领域、代表规模与能解决的问题。",
				steps: [
					"写清「X 年 + 领域 + 目标岗位」",
					"用 1 个代表规模（QPS、用户量、团队规模、成本下降）建立可信度",
					"点明擅长的技术决策或业务方向，不写性格形容词",
				],
				exampleTitle: "社招 · 个人简介",
				exampleMarkdown:
					"6 年 Web 全栈研发经验，聚焦高并发内容平台与研发效能，应聘高级全栈工程师。主导过日活 120 万产品的前端架构升级与 Node.js BFF 落地，首屏 P95 降低 42%，发布故障率下降 60%。擅长 TypeScript、React、Node.js 与端到端性能治理。",
				checklist: ["含年限与领域", "含可量化规模", "不写空泛形容词"],
			},
			experience: {
				goal: "社招的核心：用全职经历证明业务影响、独立判断与规模化交付能力。",
				steps: [
					"倒序写最近 3–5 段经历，每段 3–5 条要点，近期最详细",
					"每条用「痛点/目标 → 我的决策 → 结果与指标」：如延迟、成本、转化率、稳定性",
					"写清职责边界与协作方（产品 / 设计 / 后端 / SRE），体现影响力半径",
				],
				exampleTitle: "社招 · 工作经历",
				exampleMarkdown:
					"## 某内容平台 | 高级前端工程师 | 2023.04 — 至今\n- 主导内容详情页渲染链路重构，引入 SSR + 分段缓存，首屏 P95 从 2.1s 降至 1.1s，页面跳出率下降 8%\n- 设计并落地跨 5 条业务线的组件库与版本治理规范，需求平均交付周期缩短 30%\n- 建立前端可观测体系（错误率 / 性能 / 发布对比），线上 P1 故障从季度 3 次降至 0 次",
				checklist: ["量化业务结果", "体现决策与权衡", "职责边界清晰"],
			},
			internship: {
				goal: "社招中实习经历应压缩为 1–2 行，只保留能补强方向的内容。",
				steps: [
					"放在全职经历之后、教育经历之前，或直接省略",
					"只保留 1–2 条有明确产出的要点，不重复描述基础技能",
					"若转行或应届不久，可适当展开与当前岗位最相关的实习",
				],
				exampleTitle: "社招 · 实习经历（精简）",
				exampleMarkdown:
					"## 某科技公司 | 后端开发实习生 | 2020.07 — 2020.09\n- 参与订单对账服务改造，补齐异常重试与监控，人工对账工时每周减少约 6 小时",
				checklist: ["篇幅简短", "只留关键产出", "不喧宾夺主"],
			},
			projects: {
				goal: "只放能体现架构复杂度或可迁移能力代表项目，作为全职经历的证据补充。",
				steps: [
					"优先选择开源项目、技术攻坚或跨团队项目，并注明角色",
					"写清约束条件（规模、历史债务、团队）与方案取舍",
					"给出长期指标或外部认可（star、 adoption、专利、分享）",
				],
				exampleTitle: "社招 · 项目经历",
				exampleMarkdown:
					"## 内部低代码表单引擎 | 技术负责人 | 2024.02 — 2024.11\n- 面向 8 个业务团队设计 Schema 驱动的表单引擎，替代重复开发，需求交付由 5 人日降至 1 人日\n- 制定插件与权限扩展协议，兼容历史 120+ 表单零迁移接入\n- 沉淀文档与培训，推动 40 名研发完成自助接入",
				checklist: ["注明角色与范围", "体现取舍", "有长期指标"],
			},
			education: {
				goal: "社招只需一行基础信息，把空间留给工作经历。",
				steps: [
					"学校、专业、学历、毕业年份一行写完，通常不写具体月份",
					"除非招聘方明确要求，否则不放 GPA 与课程列表",
					"在职进修、认证可另起一行，且要与岗位相关",
				],
				exampleTitle: "社招 · 教育经历",
				exampleMarkdown: "## 某大学 | 软件工程 · 本科 | 2018",
				checklist: ["一行完成", "不堆课程", "后置展示"],
			},
			skills: {
				goal: "按岗位能力分层展示，方便招聘方与 ATS 快速检索。",
				steps: [
					"按「核心语言 / 框架与架构 / 数据与基础设施 / 工程治理」分组",
					"只列能在实际项目中举证的技能，避免宽泛的「精通」",
					"把目标 JD 高频词放在每组靠前位置",
				],
				exampleTitle: "社招 · 专业技能",
				exampleMarkdown:
					"- 核心语言：TypeScript、JavaScript、Go、SQL\n- 架构与框架：React、Next.js、Node.js BFF、微服务与缓存设计\n- 基础设施：PostgreSQL、Redis、Kubernetes、AWS\n- 工程治理：性能优化、可观测性、CI/CD、技术方案评审",
				checklist: ["分层清晰", "对齐 JD", "可被项目举证"],
			},
		},
	},
	en: {
		campus: {
			basic: {
				goal: "Let recruiters confirm identity, new-grad status and contact details in 5 seconds.",
				steps: [
					"Put your name and an exact target role matching the posting",
					"Include phone, professional email and GitHub / portfolio link",
					"City is enough for location; never include a street address",
				],
				exampleTitle: "Campus · Basic info",
				exampleMarkdown:
					"Name: Alex\nTarget role: Frontend Engineer (New Grad)\nLocation: Shanghai\nPhone: +86 138-0000-0000\nEmail: alex@example.com\nWebsite / GitHub: github.com/alex",
				checklist: [
					"Exact target role",
					"Professional email",
					"Working portfolio",
				],
			},
			summary: {
				goal: "Summarize school, focus, internship and strongest proof in 2–3 lines.",
				steps: [
					"Line 1: school, degree, graduation year and target role",
					"Line 2: your most relevant internship or project with a number",
					"Line 3: core stack and focus; skip generic self-praise",
				],
				exampleTitle: "Campus · Summary",
				exampleMarkdown:
					"BSc Computer Science (Class of 2027), applying for Frontend Engineer. Interned 3 months on a business team, shipping Vue 3 admin components and API integration that cut first contentful paint from 2.4s to 1.3s. Strong in TypeScript, React and Node.js, with an interest in tooling and accessibility.",
				checklist: ["Signals new grad", "Concrete evidence", "Under 3 lines"],
			},
			experience: {
				goal: "Optional for campus candidates; keep only directly relevant technical work.",
				steps: [
					"Leave empty if you have no full-time experience; give the space to internships and projects",
					"If you do have technical part-time or full-time work, use Company | Role | Dates",
					"Start each bullet with an action verb and an outcome",
				],
				exampleTitle: "Campus · Experience (optional)",
				exampleMarkdown:
					"## Acme Labs | Part-time Frontend Developer | 2025.07 — 2025.09\n- Delivered 6 internal dashboard pages and a shared ECharts wrapper, cutting duplicated chart code by ~40%\n- Added Vitest coverage for the core table component, raising coverage from 20% to 78%",
				checklist: [
					"Role-relevant",
					"Outcome per bullet",
					"Shorter than internships",
				],
			},
			internship: {
				goal: "The highest-signal campus section: prove you can deliver real business value as a junior.",
				steps: [
					"Title = company, subtitle = role, dates accurate to the month",
					"Use context + action + measurable result in every bullet",
					"Keep 2–4 bullets and make your own contribution unmistakable",
				],
				exampleTitle: "Campus · Internship",
				exampleMarkdown:
					"## Tencent | Full-stack Development Intern | 2026.02 — 2026.09\n- Built internal tool pages and 12 REST APIs with Vue + Node.js, adopted by 3 business teams\n- Wrapped MCP tools behind a unified invocation layer, removing ~300 lines of repeated auth and parameter code\n- Wrote a troubleshooting guide for tool-call chains and fixed 5 recurring timeout classes",
				checklist: [
					"Month-level dates",
					"Quantified results",
					"Clear personal ownership",
				],
			},
			projects: {
				goal: "When internships are limited, demonstrate engineering depth through complete projects.",
				steps: [
					"Pick projects with a demo, real users or a full technical loop",
					"State exactly which modules you owned instead of claiming the whole team's work",
					"Include verifiable outcomes: latency, coverage, deployed users or stars",
				],
				exampleTitle: "Campus · Projects",
				exampleMarkdown:
					"## Campus Marketplace | Full-stack Developer | 2025.03 — 2025.06\n- Owned search and real-time chat with React, TypeScript and PostgreSQL\n- Cut list API P95 from 480ms to 120ms via Redis caching and query indexing\n- Added CI with 42 integration tests and deployed for 600+ students",
				checklist: [
					"Ownership stated",
					"Verifiable result",
					"Repo or demo link",
				],
			},
			education: {
				goal: "Make school, major, degree and graduation date immediately visible.",
				steps: [
					"Place education high for campus hiring and include expected graduation month",
					"Add GPA, ranking, scholarships or competitions when they are strong",
					"List 3–5 relevant courses only when they map to the role",
				],
				exampleTitle: "Campus · Education",
				exampleMarkdown:
					"## State University | BSc Computer Science | 2023.09 — 2027.06\n- GPA 3.7/4.0 (top 15%), university scholarship for two consecutive years\n- Relevant coursework: Data Structures, Operating Systems, Databases, Networking",
				checklist: [
					"Graduation date",
					"Strong signals first",
					"Concise coursework",
				],
			},
			skills: {
				goal: "Pass keyword screens while showing depth through clean grouping.",
				steps: [
					"Group by language / framework / data & tooling / engineering practice",
					"Only list technologies that appear in your experience or projects",
					"Use keywords mode to mirror the JD and detailed mode to show structure",
				],
				exampleTitle: "Campus · Skills",
				exampleMarkdown:
					"- Languages: TypeScript, JavaScript, Python, SQL\n- Frontend: React, Vue 3, Tailwind CSS\n- Backend & Data: Node.js, PostgreSQL, Redis\n- Engineering: Vitest, GitHub Actions, Docker basics",
				checklist: ["Backed by bullets", "Clean groups", "Matches JD keywords"],
			},
		},
		experienced: {
			basic: {
				goal: "Give seniority signal, exact target role and reliable contact channels.",
				steps: [
					"Name the target role and level, e.g. Senior Full-stack Engineer",
					"Include phone and professional email; keep decoration symbols out for ATS",
					"Add your city to help recruiters gauge location fit",
				],
				exampleTitle: "Experienced · Basic info",
				exampleMarkdown:
					"Name: Alex\nTarget role: Senior Full-stack Engineer\nLocation: Shanghai\nPhone: +86 138-0000-0000\nEmail: alex@example.com\nWebsite / GitHub: github.com/alex",
				checklist: ["Clear level", "Complete contacts", "ATS-safe text"],
			},
			summary: {
				goal: "State years, domain, representative scale and the problems you solve in 3 lines.",
				steps: [
					"Open with years of experience, domain and target role",
					"Add one scale signal: DAU, QPS, team size or cost reduction",
					"Name your technical edge; skip personality adjectives",
				],
				exampleTitle: "Experienced · Summary",
				exampleMarkdown:
					"Full-stack engineer with 6 years building high-traffic content platforms and developer tooling. Led a frontend architecture upgrade and Node.js BFF rollout for a 1.2M DAU product, cutting P95 first paint by 42% and release incidents by 60%. Focused on TypeScript, React, Node.js and end-to-end performance.",
				checklist: [
					"Years + domain",
					"Quantified scale",
					"No empty adjectives",
				],
			},
			experience: {
				goal: "The core of an experienced resume: prove impact, judgment and delivery at scale.",
				steps: [
					"Reverse chronological, 3–5 bullets per role, most detail on the latest 3 roles",
					"Write problem → your decision → quantified result (latency, cost, conversion, reliability)",
					"Show ownership boundaries and partner teams to demonstrate influence radius",
				],
				exampleTitle: "Experienced · Experience",
				exampleMarkdown:
					"## Content Platform | Senior Frontend Engineer | 2023.04 — Present\n- Led the article rendering overhaul with SSR and segmented caching, reducing P95 first paint from 2.1s to 1.1s and bounce rate by 8%\n- Designed a shared component library and versioning policy across 5 product lines, shortening average delivery cycle by 30%\n- Built frontend observability (errors / performance / release diffs), reducing quarterly P1 incidents from 3 to 0",
				checklist: [
					"Quantified business impact",
					"Decisions and trade-offs",
					"Clear scope",
				],
			},
			internship: {
				goal: "Compress internships to 1–2 lines; keep only what reinforces the current direction.",
				steps: [
					"Place after full-time roles and before education, or omit entirely",
					"Keep 1–2 outcome-driven bullets and avoid repeating basic skills",
					"Expand only if you recently switched fields and the internship is highly relevant",
				],
				exampleTitle: "Experienced · Internship (compact)",
				exampleMarkdown:
					"## Acme Corp | Backend Intern | 2020.07 — 2020.09\n- Improved the order reconciliation service with retries and alerting, saving ~6 hours of manual work per week",
				checklist: ["Short", "Key outcome only", "Does not overshadow"],
			},
			projects: {
				goal: "Include only representative projects that add architectural or transferable proof.",
				steps: [
					"Prefer open-source, technical deep dives or cross-team initiatives, and state your role",
					"Explain constraints (scale, legacy debt, team) and the trade-offs you made",
					"Give durable metrics or external recognition (stars, adoption, talks)",
				],
				exampleTitle: "Experienced · Projects",
				exampleMarkdown:
					"## Internal Form Engine | Tech Lead | 2024.02 — 2024.11\n- Designed a schema-driven form engine adopted by 8 teams, cutting delivery from 5 to 1 engineer-day per request\n- Defined plugin and permission extension contracts, onboarding 120+ legacy forms without migration\n- Authored docs and workshops enabling 40 engineers to self-serve",
				checklist: ["Role and scope", "Trade-offs shown", "Durable metrics"],
			},
			education: {
				goal: "One line only: free up space for professional experience.",
				steps: [
					"Write school, degree, major and graduation year on a single line",
					"Skip GPA and coursework unless explicitly requested",
					"Add certifications or further study only when role-relevant",
				],
				exampleTitle: "Experienced · Education",
				exampleMarkdown:
					"## State University | BSc Software Engineering | 2018",
				checklist: ["Single line", "No coursework", "Placed last"],
			},
			skills: {
				goal: "Layer skills by capability so recruiters and ATS can scan them quickly.",
				steps: [
					"Group into core languages / frameworks & architecture / data & infra / engineering governance",
					"Only list skills you can defend with concrete project evidence",
					"Put the highest-frequency JD terms first in each group",
				],
				exampleTitle: "Experienced · Skills",
				exampleMarkdown:
					"- Core languages: TypeScript, JavaScript, Go, SQL\n- Architecture: React, Next.js, Node.js BFF, microservices & caching\n- Infrastructure: PostgreSQL, Redis, Kubernetes, AWS\n- Governance: performance engineering, observability, CI/CD, design reviews",
				checklist: ["Layered groups", "JD aligned", "Project-backed"],
			},
		},
	},
};

export function getResumeAudienceGuide(
	audience: ResumeAudience,
	locale: ResumeLocale,
): ResumeAudienceGuide {
	const base = AUDIENCE_GUIDES[locale][audience];
	return {
		audience,
		label: RESUME_AUDIENCE_LABELS[locale][audience],
		...base,
	};
}

export function getResumeSectionGuide(
	sectionId: ResumeSectionId,
	audience: ResumeAudience,
	locale: ResumeLocale,
): ResumeSectionGuide {
	return {
		sectionId,
		audience,
		...SECTION_GUIDES[locale][audience][sectionId],
	};
}

/** 每条经历 / 每个板块旁的简短提示，用于编辑区即时引导 */
export function getResumeSectionTip(
	sectionId: ResumeSectionId,
	audience: ResumeAudience,
	locale: ResumeLocale,
): string {
	const guide = getResumeSectionGuide(sectionId, audience, locale);
	return `${guide.goal} ${guide.steps[0] ?? ""}`;
}
