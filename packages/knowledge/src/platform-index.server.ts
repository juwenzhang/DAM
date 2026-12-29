import type { KnowledgeBlock } from "@dam/domain/knowledge/blocks";
import { fetchImageKitText } from "@dam/media/imagekit.server";
import { getMongoCollection } from "@dam/server-kit/db/mongo.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	PostStatus,
	PostVisibility,
} from "@dam/server-kit/generated/prisma/client";
import {
	buildIndexedChunks,
	embeddingTextForChunk,
	hashContent,
} from "./chunking";
import { loadMarkdownBlocks } from "./loaders.server";
import { embedTexts, getEmbeddingConfig } from "./providers.server";
import {
	ensurePlatformBase,
	getExistingDocumentStates,
	pruneBaseDocuments,
	upsertKnowledgeDocument,
} from "./store.server";

interface PostDocumentRecord {
	_id?: string;
	version?: string;
	sourceMarkdown?: string;
}

interface PlatformDocumentDraft {
	sourceKey: string;
	title: string;
	sourceType: string;
	sourceUrl: string;
	blocks: KnowledgeBlock[];
}

async function mapWithConcurrency<T, R>(
	items: readonly T[],
	limit: number,
	worker: (item: T) => Promise<R>,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let nextIndex = 0;
	const runnerCount = Math.min(Math.max(1, limit), items.length);
	const runners = Array.from({ length: runnerCount }, async () => {
		while (true) {
			const current = nextIndex;
			nextIndex += 1;
			if (current >= items.length) break;
			const item = items[current];
			if (item !== undefined) results[current] = await worker(item);
		}
	});
	await Promise.all(runners);
	return results;
}

function jsonToText(value: unknown): string {
	if (value === null || value === undefined) return "";
	if (typeof value === "string") return value.trim();
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	if (Array.isArray(value)) {
		return value
			.map((item) => jsonToText(item))
			.filter(Boolean)
			.join("\n");
	}
	if (typeof value === "object") {
		return Object.values(value as Record<string, unknown>)
			.map((item) => jsonToText(item))
			.filter(Boolean)
			.join(" ");
	}
	return "";
}

function markdownOrParagraphs(markdown: string): KnowledgeBlock[] {
	return loadMarkdownBlocks(markdown);
}

async function collectPostDocuments(): Promise<PlatformDocumentDraft[]> {
	const prisma = getPrisma();
	const posts = await prisma.post.findMany({
		where: {
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		orderBy: [{ publishedDate: "desc" }, { createdAt: "desc" }],
		include: {
			tags: { include: { tag: true } },
			translations: true,
		},
	});
	if (posts.length === 0) return [];

	let collection: Awaited<
		ReturnType<typeof getMongoCollection<PostDocumentRecord>>
	> = null;
	try {
		collection = await getMongoCollection<PostDocumentRecord>("post_documents");
	} catch {
		collection = null;
	}

	return mapWithConcurrency(posts, 8, async (post) => {
		let markdown = "";
		if (collection) {
			try {
				const document = await collection.findOne({ _id: post.slug });
				if (
					document?.version === post.markdownVersion &&
					document.sourceMarkdown
				) {
					markdown = document.sourceMarkdown;
				}
			} catch {
				markdown = "";
			}
		}
		if (!markdown && post.markdownPath) {
			markdown =
				(await fetchImageKitText(post.markdownPath).catch(() => null)) ?? "";
		}
		const en = post.translations.find((item) => item.locale === "en");
		const metaLines = [
			`文章标题：${post.title}`,
			en?.title ? `English title: ${en.title}` : "",
			`发布日期：${post.publishedDate.toISOString().slice(0, 10)}`,
			`标签：${post.tags.map((tag) => tag.tag.slug).join("、") || "无"}`,
			`摘要：${post.description}`,
			en?.description ? `English description: ${en.description}` : "",
		].filter(Boolean);
		const blocks: KnowledgeBlock[] = [
			{ type: "paragraph", text: metaLines.join("\n") },
			...markdownOrParagraphs(markdown),
		];
		return {
			sourceKey: `post:${post.slug}`,
			title: post.title,
			sourceType: "post",
			sourceUrl: `/blog/${post.slug}`,
			blocks,
		};
	});
}

async function collectProjectDocuments(): Promise<PlatformDocumentDraft[]> {
	const prisma = getPrisma();
	const projects = await prisma.project.findMany({
		where: { visible: true },
		orderBy: [{ featured: "desc" }, { sortOrder: "asc" }],
	});
	return projects.map((project) => {
		const metaLines = [
			`项目：${project.title ?? project.repo}`,
			`仓库：${project.owner}/${project.repo}`,
			project.description ? `简介：${project.description}` : "",
			project.descriptionEn
				? `English description: ${project.descriptionEn}`
				: "",
			`技术栈：${jsonToText(project.techStack)}`,
			project.techStackEn
				? `Tech stack: ${jsonToText(project.techStackEn)}`
				: "",
			project.startDate || project.endDate
				? `时间：${project.startDate ?? ""} - ${project.endDate ?? "至今"}`
				: "",
			`STAR：${jsonToText(project.star)}`,
		].filter(Boolean);
		const detailBlocks = [
			...markdownOrParagraphs(project.detailMarkdown ?? ""),
			...markdownOrParagraphs(project.detailMarkdownEn ?? ""),
		];
		return {
			sourceKey: `project:${project.owner}/${project.repo}`,
			title: project.title ?? `${project.owner}/${project.repo}`,
			sourceType: "project",
			sourceUrl: `/about/projects/${project.owner}/${project.repo}`,
			blocks: [
				{ type: "paragraph", text: metaLines.join("\n") },
				...detailBlocks,
			],
		};
	});
}

async function collectExperienceDocuments(): Promise<PlatformDocumentDraft[]> {
	const prisma = getPrisma();
	const experiences = await prisma.experience.findMany({
		where: { visible: true },
		orderBy: [{ sortOrder: "asc" }],
	});
	return experiences.map((experience) => {
		const lines = [
			`公司与角色：${experience.company} / ${experience.role}`,
			experience.companyEn || experience.roleEn
				? `English: ${experience.companyEn} / ${experience.roleEn}`
				: "",
			experience.department ? `部门：${experience.department}` : "",
			experience.location ? `地点：${experience.location}` : "",
			`时间：${experience.startDate} - ${experience.endDate ?? "至今"}`,
			experience.summary ? `总结：${experience.summary}` : "",
			experience.summaryEn ? `English summary: ${experience.summaryEn}` : "",
			`亮点：\n${jsonToText(experience.highlights)}`,
			experience.highlightsEn
				? `Highlights (en):\n${jsonToText(experience.highlightsEn)}`
				: "",
			`技术栈：${jsonToText(experience.techStack)}`,
		].filter(Boolean);
		return {
			sourceKey: `experience:${experience.id}`,
			title: `${experience.company} · ${experience.role}`,
			sourceType: "experience",
			sourceUrl: "/about/experience",
			blocks: [{ type: "paragraph", text: lines.join("\n") }],
		};
	});
}

async function collectSiteDocument(): Promise<PlatformDocumentDraft[]> {
	const prisma = getPrisma();
	const profile = await prisma.siteProfile.findFirst();
	if (!profile) return [];
	const lines = [
		`姓名：${profile.name}（${profile.handle}）`,
		profile.school || profile.schoolEn
			? `学校：${profile.school} ${profile.schoolEn}`
			: "",
		profile.focus || profile.focusEn
			? `方向：${profile.focus} ${profile.focusEn}`
			: "",
		`技术栈：${jsonToText(profile.techStack)}`,
		profile.aboutContent
			? `关于页内容：\n${jsonToText(profile.aboutContent)}`
			: "",
		profile.emails ? `联系方式：${jsonToText(profile.emails)}` : "",
	].filter(Boolean);
	return [
		{
			sourceKey: "site:profile",
			title: "站点资料与关于页",
			sourceType: "site",
			sourceUrl: "/about",
			blocks: [{ type: "paragraph", text: lines.join("\n") }],
		},
	];
}

async function collectPhotoDocuments(): Promise<PlatformDocumentDraft[]> {
	const prisma = getPrisma();
	const sets = await prisma.photoSet.findMany({
		where: { visible: true },
		include: {
			items: { where: { visible: true }, orderBy: { sortOrder: "asc" } },
		},
		orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }],
	});
	return sets.map((set) => {
		const lines = [
			`照片集：${set.title}${set.titleEn ? ` / ${set.titleEn}` : ""}`,
			set.caption ? `说明：${set.caption}` : "",
			set.captionEn ? `English caption: ${set.captionEn}` : "",
			set.takenAt ? `拍摄时间：${set.takenAt}` : "",
			set.location ? `地点：${set.location}` : "",
			`标签：${jsonToText(set.tags)}`,
			...set.items.map((item, index) => {
				const parts = [
					`第 ${index + 1} 张`,
					item.title || item.titleEn,
					item.caption || item.captionEn,
					item.location || item.locationEn,
					item.takenAt,
					jsonToText(item.tags),
				].filter(Boolean);
				return parts.join("；");
			}),
		].filter(Boolean);
		return {
			sourceKey: `photos:${set.id}`,
			title: set.title || "照片集",
			sourceType: "photos",
			sourceUrl: "/about/photos",
			blocks: [{ type: "paragraph", text: lines.join("\n") }],
		};
	});
}

export async function collectPlatformDocuments(): Promise<
	PlatformDocumentDraft[]
> {
	const [posts, projects, experiences, site, photos] = await Promise.all([
		collectPostDocuments(),
		collectProjectDocuments(),
		collectExperienceDocuments(),
		collectSiteDocument(),
		collectPhotoDocuments(),
	]);
	return [...posts, ...projects, ...experiences, ...site, ...photos];
}

export interface PlatformIndexResult {
	documents: number;
	chunks: number;
	skipped: number;
}

/**
 * 重建平台知识库索引：只收录已发布公开内容；内容 hash 未变化且 embedding 模型一致的文档会跳过重算。
 * 下线 / 删除的文章、项目等会在同步末尾从平台索引中移除，避免权限泄漏。
 */
export async function reindexPlatformKnowledge(): Promise<PlatformIndexResult> {
	const base = await ensurePlatformBase();
	const drafts = await collectPlatformDocuments();
	const existingStates = await getExistingDocumentStates(base.id);
	const embeddingModel = getEmbeddingConfig()?.model ?? null;

	const results = await mapWithConcurrency(drafts, 3, async (draft) => {
		try {
			const contentHash = hashContent(
				draft.blocks.map((block) => `${block.type}:${block.text}`).join("\n"),
			);
			const existing = existingStates.get(draft.sourceKey);
			if (
				existing &&
				existing.contentHash === contentHash &&
				existing.embeddingModel === embeddingModel
			) {
				return { indexedChunks: 0, skipped: true };
			}
			const chunks = buildIndexedChunks(draft.blocks);
			if (chunks.length === 0) return { indexedChunks: 0, skipped: false };
			const embeddings = await embedTexts(chunks.map(embeddingTextForChunk));
			const usedModel = embeddings?.model ?? null;
			await upsertKnowledgeDocument({
				baseId: base.id,
				sourceKey: draft.sourceKey,
				title: draft.title,
				sourceType: draft.sourceType,
				sourceUrl: draft.sourceUrl,
				contentHash,
				metadata: { embeddingModel: usedModel },
				chunks: chunks.map((chunk, index) => ({
					content: chunk.content,
					headingPath: chunk.headingPath,
					blockType: chunk.blockType,
					page: chunk.page ?? null,
					tokenCount: chunk.tokenCount,
					contentHash: chunk.contentHash,
					embedding: embeddings?.vectors[index],
					embeddingModel: usedModel,
					metadata: {
						...(chunk.page ? { page: chunk.page } : {}),
					},
				})),
			});
			return { indexedChunks: chunks.length, skipped: false };
		} catch (error) {
			console.warn(
				`[knowledge] 索引平台文档失败：${draft.sourceKey}`,
				error instanceof Error ? error.message : error,
			);
			return { indexedChunks: 0, skipped: false };
		}
	});

	const keepKeys = drafts.map((draft) => draft.sourceKey);
	const chunksIndexed = results.reduce(
		(sum, item) => sum + item.indexedChunks,
		0,
	);
	const skipped = results.filter((item) => item.skipped).length;
	await pruneBaseDocuments(base.id, keepKeys);
	return { documents: drafts.length, chunks: chunksIndexed, skipped };
}
