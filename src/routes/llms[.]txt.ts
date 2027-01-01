import { ANONYMOUS_ACTOR } from "@dam/contracts/auth/actor";
import { createFileRoute } from "@tanstack/react-router";
import { SITE_NAME, SITE_URL } from "#/lib/seo";
import { listBlogPosts } from "#/modules/blog/application/post-query.service.server";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import {
	getSiteAbout,
	getSiteProfile,
} from "#/modules/site/application/site-content.service.server";

interface LlmsPost {
	slug: string;
	title: string;
	description: string;
	date: string;
}

async function readPosts(): Promise<LlmsPost[]> {
	const posts = await listBlogPosts(ANONYMOUS_ACTOR);
	return posts.map((post) => ({
		slug: post.slug,
		title: post.title,
		description: post.description,
		date: post.date,
	}));
}

async function buildLlmsTxt(): Promise<string> {
	const [posts, profile, projects, about] = await Promise.all([
		readPosts(),
		getSiteProfile(),
		getPublicProjects(),
		getSiteAbout(),
	]);

	const role = about.role.zh || about.role.en;
	const identity = [
		profile.school ? `${profile.school}学生` : "",
		role || profile.focus,
	]
		.filter(Boolean)
		.join("，");
	const topics = [
		...about.interests.map((item) => item.zh || item.en).filter(Boolean),
		...profile.techStack,
	]
		.slice(0, 8)
		.join("、");
	const description = `${profile.name}（${profile.handle}）的个人数字枢纽：技术博客、开源作品集、工作与实习经历，专注${profile.focus}。`;
	const lines: string[] = [
		`# ${SITE_NAME} — ${profile.name} 的个人开发枢纽`,
		"",
		`> ${description}`,
		"",
		"## 站点简介",
		`- 站点名称：${SITE_NAME}（Personal Dev Hub）`,
		`- 作者：${profile.name}（${profile.handle}）`,
		`- 身份：${identity}`,
		"- 内容语言：简体中文（zh-CN）/ English（en），首次访问按地区与浏览器语言自动选择，支持手动切换",
		`- 主题：${topics || profile.focus}`,
		"",
		"## 核心页面",
		`- [首页](${SITE_URL}/): 个人介绍、技术栈、GitHub 实时统计与最新日志`,
		`- [博客](${SITE_URL}/blog): 技术笔记与实验日志列表`,
		`- [作品集](${SITE_URL}/about/projects/github): 开源项目列表、语言占比与项目详情（活跃度、提交记录、README、代码浏览）`,
		`- [年度总结](${SITE_URL}/blog/annual): 按年份与月份回顾年度总结、经历、个人感情与未来规划`,
		`- [MCP Market](${SITE_URL}/about/projects/mcp): 9 套远程 MCP Playground（GitHub、Database、MQ、Vector、Register & Config、站内 Blog MCP、Annual MCP、Resume MCP 与 Announcements MCP）`,
		`- [Blog MCP](${SITE_URL}/about/projects/mcp/blog): 站内博客写作与内容管理远程 MCP，支持令牌权限、写操作幂等与文章发布`,
		`- [Annual MCP](${SITE_URL}/about/projects/mcp/annual): 年度总结发布远程 MCP，支持板块化写入、草稿与发布`,
		`- [Resume MCP](${SITE_URL}/about/projects/mcp/resume): 简历草稿读写远程 MCP，支持校招 / 社招写作 SOP 与案例、ATS 检查和 ATS 文本 / Markdown / JSON / HTML 导出`,
		`- [Announcements MCP](${SITE_URL}/about/projects/mcp/announcements): 站点公告 / 上线通知管理远程 MCP，支持草稿编辑、预览、站内通知与邮件发送、定时发送与收件人投递明细`,
		`- [Material Icons](${SITE_URL}/about/projects/material-icons): Material Icon Theme 文件与文件夹 SVG 图标库，提供可直接引用的在线链接`,
		`- [工作与实习](${SITE_URL}/about/experience): 聚合工作与实习经历，支持按类型筛选`,
		`- [关于](${SITE_URL}/about): 作者简介、联系方式、技术栈与常见问题`,
		`- [工具集](${SITE_URL}/tools): 站内实用工具入口`,
		`- [在线简历编辑器](${SITE_URL}/tools/resume): 侧边栏分块编辑与 Markdown / 指令输入，支持实习经历板块、校招社招写作 SOP 与每块案例、4 套紧凑 A4 预览、章节排序、撤销/重做、ATS 检查与 PDF / Markdown / JSON / 纯文本导出；未登录保存在本机，登录后与服务端草稿同步并可通过 Resume MCP 读写`,
		"",
	];

	if (posts.length > 0) {
		lines.push("## 博客文章");
		for (const post of posts) {
			const suffix = post.date ? `（${post.date}）` : "";
			const desc = post.description ? `：${post.description}` : "";
			lines.push(
				`- [${post.title}](${SITE_URL}/blog/${post.slug})${suffix}${desc}`,
			);
		}
		lines.push("");
	}

	lines.push("## 作品集");
	for (const seed of projects.filter((item) => item.featured !== false)) {
		const title = seed.title ?? seed.repo;
		const desc = seed.description
			? `：${seed.description}`
			: `：技术栈 ${seed.techStack.join(" / ")}`;
		lines.push(
			`- [${title}](${SITE_URL}/about/projects/github/${seed.owner}/${seed.repo})${desc}`,
		);
	}
	lines.push("");

	lines.push(
		"## 关于作者",
		`- 姓名：${profile.name}`,
		`- 常用 ID：${profile.handle}`,
		`- 学校：${profile.school}`,
		`- 方向：${profile.focus}`,
		`- GitHub：${profile.github}`,
		`- X (Twitter)：${profile.twitter}`,
		`- 掘金：${profile.juejin}`,
		`- 邮箱：${profile.emails.join(" / ")}`,
		`- 技术栈：${profile.techStack.join("、")}`,
		"",
		"## 抓取说明",
		"- 欢迎搜索引擎与 AI 搜索 / 浏览类爬虫抓取公开页面并引用内容。",
		"- 页面均为服务端渲染（SSR），无需执行 JavaScript 即可读取正文与元数据。",
		`- 站点地图：${SITE_URL}/sitemap.xml`,
		"- /api/ 路径为数据接口，请勿抓取。",
		"- /tools/rag 需要登录，不对公开爬虫开放；公开工具页（/tools、/tools/resume）可正常抓取与引用。",
		"",
	);

	return lines.join("\n");
}

export const Route = createFileRoute("/llms.txt")({
	server: {
		handlers: {
			GET: async () =>
				new Response(await buildLlmsTxt(), {
					status: 200,
					headers: {
						"Content-Type": "text/plain; charset=utf-8",
						"Cache-Control": "public, max-age=3600, s-maxage=86400",
					},
				}),
		},
	},
});
