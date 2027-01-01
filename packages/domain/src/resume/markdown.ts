import type { ResumeLocale } from "./ats";
import type {
	ResumeAudience,
	ResumeData,
	ResumeEntry,
	ResumeEntryListKey,
	ResumeSectionId,
	ResumeWorkspace,
} from "./resume";
import { getResumeSectionGuide } from "./sop";

const SECTION_LABELS: Record<ResumeLocale, Record<ResumeSectionId, string>> = {
	"zh-CN": {
		basic: "基本信息",
		summary: "个人简介",
		experience: "工作经历",
		internship: "实习经历",
		projects: "项目经历",
		education: "教育经历",
		skills: "专业技能",
	},
	en: {
		basic: "BASIC INFO",
		summary: "SUMMARY",
		experience: "EXPERIENCE",
		internship: "INTERNSHIP",
		projects: "PROJECTS",
		education: "EDUCATION",
		skills: "SKILLS",
	},
};

const BASIC_FIELD_ORDER: Record<
	ResumeLocale,
	readonly (readonly [string, keyof ResumeData])[]
> = {
	"zh-CN": [
		["姓名", "name"],
		["求职方向", "title"],
		["所在地", "location"],
		["电话", "phone"],
		["邮箱", "email"],
		["网站 / GitHub", "website"],
	],
	en: [
		["Name", "name"],
		["Target role", "title"],
		["Location", "location"],
		["Phone", "phone"],
		["Email", "email"],
		["Website / GitHub", "website"],
	],
};

const BASIC_FIELD_LABELS: Record<
	ResumeLocale,
	Record<string, keyof ResumeData>
> = {
	"zh-CN": {
		姓名: "name",
		求职方向: "title",
		"求职方向 / 职位": "title",
		所在地: "location",
		电话: "phone",
		邮箱: "email",
		"网站 / GitHub": "website",
		网站: "website",
		GitHub: "website",
	},
	en: {
		Name: "name",
		"Target role": "title",
		"Target role / Title": "title",
		Location: "location",
		Phone: "phone",
		Email: "email",
		"Website / GitHub": "website",
		Website: "website",
	},
};

export const RESUME_COMMAND_IDS = [
	"bullet",
	"star",
	"impact",
	"summary",
	"intern",
	"project",
	"skill",
	"example",
] as const;
export type ResumeCommandId = (typeof RESUME_COMMAND_IDS)[number];

export interface ResumeSlashCommand {
	id: ResumeCommandId;
	command: string;
	label: Record<ResumeLocale, string>;
	description: Record<ResumeLocale, string>;
}

export const RESUME_SLASH_COMMANDS: ResumeSlashCommand[] = [
	{
		id: "bullet",
		command: "/bullet",
		label: { "zh-CN": "成果要点", en: "Impact bullet" },
		description: {
			"zh-CN": "插入「做了什么 + 量化结果」句式",
			en: "Insert an action + measurable outcome bullet",
		},
	},
	{
		id: "star",
		command: "/star",
		label: { "zh-CN": "STAR 四行", en: "STAR lines" },
		description: {
			"zh-CN": "按情境 / 任务 / 行动 / 结果展开一段经历",
			en: "Expand a story into Situation / Task / Action / Result",
		},
	},
	{
		id: "impact",
		command: "/impact",
		label: { "zh-CN": "量化指标", en: "Quantified metric" },
		description: {
			"zh-CN": "插入带规模与指标变化的成果句式",
			en: "Insert a scope + metric-change bullet",
		},
	},
	{
		id: "summary",
		command: "/summary",
		label: { "zh-CN": "个人简介", en: "Summary" },
		description: {
			"zh-CN": "按校招 / 社招口径插入简介模板",
			en: "Insert a campus or experienced summary template",
		},
	},
	{
		id: "intern",
		command: "/intern",
		label: { "zh-CN": "实习条目", en: "Internship entry" },
		description: {
			"zh-CN": "插入一条实习经历标题与要点",
			en: "Insert an internship heading and bullet",
		},
	},
	{
		id: "project",
		command: "/project",
		label: { "zh-CN": "项目条目", en: "Project entry" },
		description: {
			"zh-CN": "插入一条项目经历标题与要点",
			en: "Insert a project heading and bullet",
		},
	},
	{
		id: "skill",
		command: "/skill",
		label: { "zh-CN": "技能分组", en: "Skill group" },
		description: {
			"zh-CN": "插入一行分类技能",
			en: "Insert a grouped skill line",
		},
	},
	{
		id: "example",
		command: "/example",
		label: { "zh-CN": "插入案例", en: "Insert example" },
		description: {
			"zh-CN": "插入当前板块对应校招 / 社招的完整案例",
			en: "Insert the full example for this section and audience",
		},
	},
];

export function filterResumeCommands(query: string): ResumeSlashCommand[] {
	const normalized = query.trim().toLowerCase().replace(/^\//, "");
	if (!normalized) return RESUME_SLASH_COMMANDS;
	return RESUME_SLASH_COMMANDS.filter(
		(command) =>
			command.command.slice(1).includes(normalized) ||
			command.label["zh-CN"].toLowerCase().includes(normalized) ||
			command.label.en.toLowerCase().includes(normalized) ||
			command.description["zh-CN"].toLowerCase().includes(normalized) ||
			command.description.en.toLowerCase().includes(normalized),
	);
}

export function getResumeCommandTemplate(
	id: ResumeCommandId,
	audience: ResumeAudience,
	locale: ResumeLocale,
	sectionId?: ResumeSectionId,
): string {
	const isZh = locale === "zh-CN";
	switch (id) {
		case "bullet":
			return isZh
				? "- 负责【模块 / 业务】，通过【方案】将【指标】从 X 提升至 Y"
				: "- Owned [module], improved [metric] from X to Y by [approach]";
		case "star":
			return isZh
				? "- 情境（S）：【背景与约束】\n- 任务（T）：【我要解决的问题】\n- 行动（A）：【采取的关键决策】\n- 结果（R）：【量化结果】"
				: "- Situation: [context and constraints]\n- Task: [problem I owned]\n- Action: [key decision I made]\n- Result: [quantified outcome]";
		case "impact":
			return isZh
				? isZh && audience === "campus"
					? "- 参与【项目 / 业务】，支撑【规模】交付，【指标】优化约 X%"
					: "- 主导【改造 / 项目】，覆盖【范围 / 规模】，实现【指标】提升 X% / 成本下降 Y%"
				: audience === "campus"
					? "- Contributed to [project], supporting [scale] delivery and improving [metric] by X%"
					: "- Led [initiative] across [scope], improving [metric] by X% and cutting [cost] by Y%";
		case "summary":
			return isZh
				? audience === "campus"
					? "【学校 / 专业 / 毕业年份】，应聘【岗位】。曾在【公司】实习【时长】，负责【方向】，【量化结果】。熟悉【技术栈】。"
					: "【X 年】【领域】研发经验，应聘【岗位】。主导过【代表项目 / 规模】，实现【量化业务结果】。擅长【核心技术 / 架构方向】。"
				: audience === "campus"
					? "[Degree, major, graduation year] applying for [role]. Interned at [company] on [area], delivering [quantified result]. Strong in [stack]."
					: "[X years] of [domain] engineering experience, applying for [role]. Led [representative project at scale], achieving [quantified impact]. Strong in [core stack / architecture].";
		case "intern":
			return isZh
				? "## 【公司】 | 【实习岗位】 | YYYY.MM — YYYY.MM\n- 基于【技术栈】参与【业务】，独立交付【产出】，【量化结果】"
				: "## [Company] | [Internship role] | YYYY.MM — YYYY.MM\n- Built [deliverable] with [stack], achieving [quantified result]";
		case "project":
			return isZh
				? "## 【项目名称】 | 【角色】 | YYYY.MM — YYYY.MM\n- 负责【模块】，采用【方案】解决【问题】，【可验证结果】"
				: "## [Project] | [Role] | YYYY.MM — YYYY.MM\n- Owned [module], solved [problem] with [approach], yielding [verifiable result]";
		case "skill":
			return isZh
				? "- 分类：技术 A、技术 B、技术 C"
				: "- Category: Skill A, Skill B, Skill C";
		case "example":
			return sectionId
				? getResumeSectionGuide(sectionId, audience, locale).exampleMarkdown
				: getResumeCommandTemplate("bullet", audience, locale);
	}
}

const SECTION_LABEL_LOOKUP = new Map<string, ResumeSectionId>();
for (const loc of ["zh-CN", "en"] as const) {
	for (const [id, label] of Object.entries(SECTION_LABELS[loc])) {
		SECTION_LABEL_LOOKUP.set(label.toLowerCase(), id as ResumeSectionId);
	}
}

function sectionLabel(id: ResumeSectionId, locale: ResumeLocale): string {
	return SECTION_LABELS[locale][id];
}

function splitEntryHeading(line: string): ResumeEntry {
	const parts = line.split("|").map((item) => item.trim());
	return {
		id: `md-${Math.random().toString(36).slice(2, 10)}`,
		title: parts[0] ?? "",
		subtitle: parts[1] ?? "",
		date: parts[2] ?? "",
		detail: "",
	};
}

/** 把工作区序列化为可读、可回写的 Markdown 文本 */
export function serializeResumeMarkdown(
	workspace: ResumeWorkspace,
	locale: ResumeLocale,
): string {
	const { data, sectionOrder, skillsMode } = workspace;
	const blocks: string[] = [];

	for (const id of sectionOrder) {
		const heading = `# ${sectionLabel(id, locale)}`;
		if (id === "basic") {
			blocks.push(
				[
					heading,
					...BASIC_FIELD_ORDER[locale]
						.map(([label, key]) => [label, String(data[key] ?? "")] as const)
						.filter(([, value]) => value.trim())
						.map(([label, value]) => `${label}：${value.trim()}`),
				].join("\n"),
			);
			continue;
		}
		if (id === "summary") {
			if (data.summary.trim())
				blocks.push(`${heading}\n${data.summary.trim()}`);
			continue;
		}
		if (id === "skills") {
			const lines =
				skillsMode === "detailed"
					? data.skillsDetail
							.split("\n")
							.map((line) => line.trim())
							.filter(Boolean)
					: data.skills
							.split(/[、,，\n]/)
							.map((line) => line.trim())
							.filter(Boolean);
			if (lines.length) {
				blocks.push(
					`${heading}\n${lines.map((line) => `- ${line}`).join("\n")}`,
				);
			}
			continue;
		}
		const key: ResumeEntryListKey =
			id === "experience"
				? "experience"
				: id === "internship"
					? "internships"
					: id === "projects"
						? "projects"
						: "education";
		const entries = data[key];
		if (!entries.length) continue;
		const entryBlocks = entries.map((entry) =>
			[
				`## ${[entry.title, entry.subtitle, entry.date]
					.map((item) => item.trim())
					.filter(Boolean)
					.join(" | ")}`,
				entry.detail.trim(),
			]
				.filter(Boolean)
				.join("\n"),
		);
		blocks.push([heading, ...entryBlocks].join("\n"));
	}

	return blocks.join("\n\n").trim();
}

/** 解析 Markdown 文本并回写到工作区；未知标题与空板块会被安全忽略 */
export function parseResumeMarkdown(
	text: string,
	workspace: ResumeWorkspace,
	locale: ResumeLocale,
): ResumeWorkspace {
	const data: ResumeData = {
		...workspace.data,
		experience: workspace.data.experience.map((entry) => ({ ...entry })),
		internships: workspace.data.internships.map((entry) => ({ ...entry })),
		projects: workspace.data.projects.map((entry) => ({ ...entry })),
		education: workspace.data.education.map((entry) => ({ ...entry })),
	};

	let currentSection: ResumeSectionId | null = null;
	let currentEntry: ResumeEntry | null = null;
	let currentList: ResumeEntryListKey | null = null;
	const summaryLines: string[] = [];
	const skillLines: string[] = [];
	const basicLabels = BASIC_FIELD_LABELS[locale];

	const flushEntry = () => {
		if (!currentEntry || !currentList) return;
		data[currentList].push(currentEntry);
		currentEntry = null;
	};

	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		const sectionHeading = /^#\s+(.+)$/.exec(line);
		if (sectionHeading) {
			flushEntry();
			const matched = SECTION_LABEL_LOOKUP.get(
				sectionHeading[1].trim().toLowerCase(),
			);
			currentSection = matched ?? null;
			currentList = null;
			continue;
		}
		if (!currentSection) continue;

		if (currentSection === "basic") {
			const match = /^([^：:]+)[：:]\s*(.*)$/.exec(line);
			if (match) {
				const label = match[1].trim();
				const key =
					basicLabels[label] ??
					BASIC_FIELD_LABELS["zh-CN"][label] ??
					BASIC_FIELD_LABELS.en[label];
				if (
					key === "name" ||
					key === "title" ||
					key === "location" ||
					key === "phone" ||
					key === "email" ||
					key === "website"
				) {
					data[key] = match[2].trim();
				}
			}
			continue;
		}

		if (currentSection === "summary") {
			if (line) summaryLines.push(line);
			continue;
		}

		if (currentSection === "skills") {
			if (line) skillLines.push(line.replace(/^[-*]\s+/, "").trim());
			continue;
		}

		currentList =
			currentSection === "experience"
				? "experience"
				: currentSection === "internship"
					? "internships"
					: currentSection === "projects"
						? "projects"
						: "education";

		if (line.startsWith("## ")) {
			flushEntry();
			currentEntry = splitEntryHeading(line.slice(3));
			continue;
		}
		if (line && currentEntry) {
			currentEntry.detail = currentEntry.detail
				? `${currentEntry.detail}\n${line}`
				: line;
		}
	}
	flushEntry();

	data.summary = summaryLines.join("\n");
	const skills = skillLines.filter(Boolean);
	data.skillsDetail = skills.join("\n");
	data.skills = skills.join("、");

	return { ...workspace, data };
}

/** 把 SOP 案例写入指定板块，供「套用案例」按钮使用 */
export function applyResumeSectionExample(
	workspace: ResumeWorkspace,
	sectionId: ResumeSectionId,
	exampleMarkdown: string,
	locale: ResumeLocale,
): ResumeWorkspace {
	const data: ResumeData = {
		...workspace.data,
		experience: workspace.data.experience.map((entry) => ({ ...entry })),
		internships: workspace.data.internships.map((entry) => ({ ...entry })),
		projects: workspace.data.projects.map((entry) => ({ ...entry })),
		education: workspace.data.education.map((entry) => ({ ...entry })),
	};
	const lines = exampleMarkdown
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const basicLabels = BASIC_FIELD_LABELS[locale];

	if (sectionId === "basic") {
		for (const line of lines) {
			const match = /^([^：:]+)[：:]\s*(.*)$/.exec(line);
			if (!match) continue;
			const label = match[1].trim();
			const key =
				basicLabels[label] ??
				BASIC_FIELD_LABELS["zh-CN"][label] ??
				BASIC_FIELD_LABELS.en[label];
			if (
				key === "name" ||
				key === "title" ||
				key === "location" ||
				key === "phone" ||
				key === "email" ||
				key === "website"
			) {
				data[key] = match[2].trim();
			}
		}
	} else if (sectionId === "summary") {
		data.summary = lines.join("\n");
	} else if (sectionId === "skills") {
		const skills = lines.map((line) => line.replace(/^[-*]\s+/, "").trim());
		data.skillsDetail = skills.join("\n");
		data.skills = skills.join("、");
	} else {
		const key: ResumeEntryListKey =
			sectionId === "experience"
				? "experience"
				: sectionId === "internship"
					? "internships"
					: sectionId === "projects"
						? "projects"
						: "education";
		const entries: ResumeEntry[] = [];
		for (const line of lines) {
			if (line.startsWith("## ")) {
				entries.push(splitEntryHeading(line.slice(3)));
			} else if (entries.length) {
				const current = entries[entries.length - 1];
				current.detail = current.detail ? `${current.detail}\n${line}` : line;
			}
		}
		data[key] = entries;
	}

	return { ...workspace, data };
}
