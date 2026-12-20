import { createHash } from "node:crypto";
import matter from "gray-matter";
import { z } from "zod";
import { generateCoverBuffer } from "#/features/media/cover.server";
import {
	deleteImageKitFiles,
	listImageKitFolderFileIds,
	uploadToImageKit,
} from "#/features/media/imagekit.server";
import {
	blogCoverFolder,
	blogCoverPath,
	imagekitUrl,
	isImageKitPath,
	normalizeImageKitPath,
	postMarkdownFolder,
	postMarkdownPath,
} from "#/features/media/imagekit-paths";
import { getMongoCollection } from "#/features/media/mongo.server";
import {
	bumpBlogCacheVersion,
	cacheSetJson,
	getBlogCacheVersion,
} from "#/features/media/redis.server";
import { PostStatus } from "#/generated/prisma/client";
import { formatDateInTimeZone } from "#/lib/date";
import { getPrisma } from "#/lib/prisma.server";
import { BLOG_CACHE_SCHEMA, type TocItem } from "./index";
import { parseMarkdown } from "./markdown";

export type PostEditorInput = {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage?: string;
	coverPrompt?: string;
	status: "draft" | "published";
	content: string;
};

const postInputSchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug 只能包含小写字母、数字和连字符"),
	title: z.string().trim().min(1, "标题不能为空").max(200),
	titleEn: z.string().trim().max(200).optional().or(z.literal("")),
	description: z.string().trim().min(1, "摘要不能为空").max(2000),
	descriptionEn: z.string().trim().max(2000).optional().or(z.literal("")),
	date: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD"),
	tags: z.array(z.string().trim().min(1)).max(30).default([]),
	coverImage: z.string().trim().optional().or(z.literal("")),
	coverPrompt: z.string().trim().max(1000).optional().or(z.literal("")),
	status: z.enum(["draft", "published"]),
	content: z.string().min(1, "正文不能为空"),
});

export function normalizeDateValue(value: unknown): string {
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return formatDateInTimeZone(value);
	}
	if (typeof value === "string") {
		const match = value.match(/\d{4}-\d{2}-\d{2}/);
		if (match) return match[0];
		const parsed = new Date(value);
		if (!Number.isNaN(parsed.getTime())) return formatDateInTimeZone(parsed);
	}
	return formatDateInTimeZone();
}

export function normalizeTags(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value
			.map((item) => String(item).trim().toLowerCase())
			.filter(Boolean);
	}
	if (typeof value === "string") {
		return value
			.split(/[,，\s]+/)
			.map((item) => item.trim().toLowerCase())
			.filter(Boolean);
	}
	return [];
}

export function slugify(value: string): string {
	return value
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80);
}

function sha256(value: string | Buffer): string {
	return createHash("sha256").update(value).digest("hex");
}

/** 内容寻址版本号：同一份内容 + 同一封面永远得到同一个版本，避免重复上传。 */
function buildVersion(key: string): string {
	return sha256(key).slice(0, 16);
}

function buildMarkdown(
	input: PostEditorInput,
	coverImage: string,
): { source: string; format: "yaml" } {
	const data: Record<string, unknown> = {
		slug: input.slug,
		title: input.title,
		description: input.description,
		date: input.date,
		tags: input.tags,
		coverImage,
	};
	if (input.titleEn) data.titleEn = input.titleEn;
	if (input.descriptionEn) data.descriptionEn = input.descriptionEn;
	if (input.coverPrompt) data.coverPrompt = input.coverPrompt;
	return {
		source: matter.stringify(input.content.trim(), data),
		format: "yaml",
	};
}

export interface PublishOptions {
	/** 迁移旧文章时传入本地封面图 Buffer，直接上传 ImageKit */
	coverBuffer?: Buffer;
}

export interface PublishResult {
	slug: string;
	status: "draft" | "published";
	version: string;
	markdownPath: string | null;
	coverImagePath: string | null;
	coverImageUrl: string;
	coverSource?: "imglink" | "fallback" | "provided";
	url: string;
}

interface PostDocument {
	_id: string;
	slug: string;
	version: string;
	contentHash: string;
	status: "draft" | "published";
	meta: Record<string, unknown>;
	html: string;
	toc: TocItem[];
	sourceMarkdown: string;
	updatedAt: string;
}

export async function publishPost(
	rawInput: PostEditorInput,
	options: PublishOptions = {},
): Promise<PublishResult> {
	const parsed = postInputSchema.safeParse({
		...rawInput,
		tags: normalizeTags(rawInput.tags),
	});
	if (!parsed.success) {
		const message = parsed.error.issues
			.map((issue) => issue.message)
			.filter(Boolean)
			.join("；");
		throw new Error(`文章内容校验失败：${message}`);
	}
	const input = parsed.data as PostEditorInput;
	const prisma = getPrisma();

	const existing = await prisma.post.findUnique({
		where: { slug: input.slug },
	});

	const contentFingerprint = sha256(
		JSON.stringify({
			slug: input.slug,
			title: input.title,
			titleEn: input.titleEn || "",
			description: input.description,
			descriptionEn: input.descriptionEn || "",
			date: input.date,
			tags: input.tags,
			coverPrompt: input.coverPrompt || "",
			content: input.content,
		}),
	);

	let coverImagePath: string | null = input.coverImage || null;
	let coverFileId: string | undefined;
	let coverSource: PublishResult["coverSource"];
	let markdownPath: string | null = existing?.markdownPath ?? null;
	let version = "";

	if (input.status === "published") {
		let coverBuffer: Buffer | null = options.coverBuffer ?? null;

		// 1) 封面解析：
		//    - 显式传入 coverImage / coverBuffer：使用新的封面
		//    - 否则已有文章复用已有封面，避免重复发布时反复生成/上传
		//    - 首次发布且没有任何封面时才自动生成
		if (coverImagePath) {
			coverSource = "provided";
		} else if (coverBuffer) {
			coverSource = "provided";
		} else if (existing?.coverImagePath) {
			coverImagePath = existing.coverImagePath;
		} else {
			const generated = await generateCoverBuffer({
				slug: input.slug,
				title: input.title,
				description: input.description,
				tags: input.tags,
				prompt: input.coverPrompt,
				content: input.content,
			});
			coverBuffer = generated.buffer;
			coverSource = generated.source;
		}

		// 幂等快速路径：正文与元数据完全一致，且复用了已有封面路径
		if (
			existing?.status === PostStatus.PUBLISHED &&
			existing.markdownPath &&
			existing.markdownVersion &&
			existing.coverImagePath &&
			coverImagePath === existing.coverImagePath &&
			!coverBuffer
		) {
			const candidateHash = sha256(buildMarkdown(input, coverImagePath).source);
			if (existing.contentHash === candidateHash) {
				return {
					slug: input.slug,
					status: "published",
					version: existing.markdownVersion,
					markdownPath: existing.markdownPath,
					coverImagePath: existing.coverImagePath,
					coverImageUrl: imagekitUrl(existing.coverImagePath),
					url: `/blog/${input.slug}`,
				};
			}
		}

		const coverFingerprint = coverBuffer
			? `buffer:${sha256(coverBuffer)}`
			: `path:${coverImagePath || ""}`;
		version = buildVersion(`${contentFingerprint}\n${coverFingerprint}`);

		// 内容寻址命中：同一份正文与封面已经发布过，直接返回，避免重复写入
		if (
			existing?.status === PostStatus.PUBLISHED &&
			existing.markdownVersion === version &&
			existing.markdownPath === postMarkdownPath(input.slug, version) &&
			existing.coverImagePath &&
			(!coverBuffer ||
				existing.coverImagePath === blogCoverPath(input.slug, version)) &&
			existing.contentHash ===
				sha256(buildMarkdown(input, existing.coverImagePath).source)
		) {
			return {
				slug: input.slug,
				status: "published",
				version: existing.markdownVersion,
				markdownPath: existing.markdownPath,
				coverImagePath: existing.coverImagePath,
				coverImageUrl: imagekitUrl(existing.coverImagePath),
				coverSource,
				url: `/blog/${input.slug}`,
			};
		}

		// 2) 上传封面（仅当本次有新的封面 Buffer，且目标路径尚未存在时）
		if (coverBuffer) {
			const expectedCoverPath = blogCoverPath(input.slug, version);
			const existingCoverAsset = await prisma.mediaAsset.findUnique({
				where: { path: expectedCoverPath },
			});
			const coverAlreadyStored =
				existing?.coverImagePath === expectedCoverPath &&
				existing?.markdownVersion === version &&
				Boolean(existingCoverAsset);
			if (coverAlreadyStored) {
				coverImagePath = existing?.coverImagePath || expectedCoverPath;
				coverFileId = existingCoverAsset?.fileId ?? undefined;
			} else {
				const uploadedCover = await uploadToImageKit({
					file: coverBuffer,
					fileName: `${version}.webp`,
					folder: blogCoverFolder(input.slug),
					tags: ["cover", input.slug],
					customMetadata: {
						title: input.title,
						category: "cover",
						slug: input.slug,
						version,
					},
				});
				coverImagePath = uploadedCover.filePath;
				coverFileId = uploadedCover.fileId;
			}
		}

		// 3) 组装 Markdown；同一版本路径已存在时跳过重复上传
		const { source } = buildMarkdown(input, coverImagePath || "");
		const contentHash = sha256(source);
		const expectedMarkdownPath = postMarkdownPath(input.slug, version);
		const existingMarkdownAsset = await prisma.mediaAsset.findUnique({
			where: { path: expectedMarkdownPath },
		});
		let finalMarkdownPath: string;
		let markdownFileId: string | undefined;
		if (
			existing?.markdownPath === expectedMarkdownPath &&
			existing?.markdownVersion === version &&
			existing?.contentHash === contentHash &&
			existingMarkdownAsset
		) {
			finalMarkdownPath = expectedMarkdownPath;
			markdownFileId = existingMarkdownAsset.fileId ?? undefined;
		} else {
			const uploadedMarkdown = await uploadToImageKit({
				file: Buffer.from(source, "utf-8"),
				fileName: `${version}.md`,
				folder: postMarkdownFolder(input.slug),
				tags: ["post", input.slug, "published"],
				customMetadata: {
					title: input.title,
					category: "post",
					slug: input.slug,
					version,
					contentHash,
				},
			});
			finalMarkdownPath = uploadedMarkdown.filePath;
			markdownFileId = uploadedMarkdown.fileId;
		}
		markdownPath = finalMarkdownPath;

		const parsedDoc = await parseMarkdown(source);
		const publishedAt = existing?.publishedAt ?? new Date();

		const publishedTranslations = [
			{
				locale: "zh-CN",
				title: input.title,
				description: input.description,
			},
		];
		if (input.titleEn || input.descriptionEn) {
			publishedTranslations.push({
				locale: "en",
				title: input.titleEn || input.title,
				description: input.descriptionEn || input.description,
			});
		}
		const publishedTagCreates = input.tags.map((tagSlug) => ({
			tag: {
				connectOrCreate: {
					where: { slug: tagSlug },
					create: { slug: tagSlug },
				},
			},
		}));

		const post = await prisma.post.upsert({
			where: { slug: input.slug },
			create: {
				slug: input.slug,
				status: PostStatus.PUBLISHED,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: finalMarkdownPath,
				markdownVersion: version,
				contentHash,
				publishedAt,
				translations: { create: publishedTranslations },
				tags: { create: publishedTagCreates },
			},
			update: {
				status: PostStatus.PUBLISHED,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: finalMarkdownPath,
				markdownVersion: version,
				contentHash,
				publishedAt,
				translations: { deleteMany: {}, create: publishedTranslations },
				tags: { deleteMany: {}, create: publishedTagCreates },
			},
		});

		const sideEffects = [
			prisma.postVersion.upsert({
				where: {
					postId_version: { postId: post.id, version },
				},
				create: {
					postId: post.id,
					version,
					markdownPath: finalMarkdownPath,
					contentHash,
				},
				update: { markdownPath: finalMarkdownPath, contentHash },
			}),
			prisma.mediaAsset.upsert({
				where: { path: finalMarkdownPath },
				create: {
					fileId: markdownFileId,
					path: finalMarkdownPath,
					kind: "markdown",
					ownerType: "post",
					ownerId: input.slug,
					meta: { version, contentHash },
				},
				update: {
					fileId: markdownFileId,
					ownerType: "post",
					ownerId: input.slug,
					meta: { version, contentHash },
				},
			}),
		];
		if (coverImagePath && isImageKitPath(coverImagePath)) {
			sideEffects.push(
				prisma.mediaAsset.upsert({
					where: { path: coverImagePath },
					create: {
						fileId: coverFileId,
						path: coverImagePath,
						kind: "cover",
						ownerType: "post",
						ownerId: input.slug,
						meta: { version, source: coverSource ?? "provided" },
					},
					update: {
						fileId: coverFileId,
						ownerType: "post",
						ownerId: input.slug,
						meta: { version, source: coverSource ?? "provided" },
					},
				}),
			);
		}
		await prisma.$transaction(sideEffects);

		await upsertMongoDocument({
			_id: input.slug,
			slug: input.slug,
			version,
			contentHash,
			status: "published",
			meta: {
				slug: input.slug,
				title: input.title,
				titleEn: input.titleEn || undefined,
				description: input.description,
				descriptionEn: input.descriptionEn || undefined,
				date: input.date,
				tags: input.tags,
				coverImage: coverImagePath ? imagekitUrl(coverImagePath) : "",
				filePath: finalMarkdownPath,
			},
			html: parsedDoc.html,
			toc: parsedDoc.toc,
			sourceMarkdown: source,
			updatedAt: new Date().toISOString(),
		});

		await bumpBlogCacheVersion();
		await warmDetailCache(input.slug, version, {
			slug: input.slug,
			title: input.title,
			titleEn: input.titleEn || undefined,
			description: input.description,
			descriptionEn: input.descriptionEn || undefined,
			date: input.date,
			tags: input.tags,
			coverImage: coverImagePath ? imagekitUrl(coverImagePath) : "",
			filePath: finalMarkdownPath,
			html: parsedDoc.html,
			toc: parsedDoc.toc,
		});

		return {
			slug: input.slug,
			status: "published",
			version,
			markdownPath,
			coverImagePath,
			coverImageUrl: coverImagePath ? imagekitUrl(coverImagePath) : "",
			coverSource,
			url: `/blog/${input.slug}`,
		};
	}

	// 草稿：不上传 ImageKit 公开目录，原文保存在 MongoDB，PRD/DB 记录元数据
	const draftMarkdown = buildMarkdown(input, coverImagePath || "").source;
	const draftHash = createHash("sha256").update(draftMarkdown).digest("hex");
	version = `draft-${buildVersion(draftMarkdown)}`;
	const parsedDraft = await parseMarkdown(draftMarkdown);

	const draftTranslations = [
		{
			locale: "zh-CN",
			title: input.title,
			description: input.description,
		},
	];
	if (input.titleEn || input.descriptionEn) {
		draftTranslations.push({
			locale: "en",
			title: input.titleEn || input.title,
			description: input.descriptionEn || input.description,
		});
	}
	const draftTagCreates = input.tags.map((tagSlug) => ({
		tag: {
			connectOrCreate: {
				where: { slug: tagSlug },
				create: { slug: tagSlug },
			},
		},
	}));

	await prisma.post.upsert({
		where: { slug: input.slug },
		create: {
			slug: input.slug,
			status: PostStatus.DRAFT,
			title: input.title,
			description: input.description,
			publishedDate: new Date(`${input.date}T00:00:00.000Z`),
			coverImagePath,
			markdownPath: null,
			markdownVersion: version,
			contentHash: draftHash,
			publishedAt: null,
			translations: { create: draftTranslations },
			tags: { create: draftTagCreates },
		},
		update: {
			status: PostStatus.DRAFT,
			title: input.title,
			description: input.description,
			publishedDate: new Date(`${input.date}T00:00:00.000Z`),
			coverImagePath,
			markdownVersion: version,
			contentHash: draftHash,
			translations: { deleteMany: {}, create: draftTranslations },
			tags: { deleteMany: {}, create: draftTagCreates },
		},
	});

	await upsertMongoDocument({
		_id: input.slug,
		slug: input.slug,
		version,
		contentHash: draftHash,
		status: "draft",
		meta: {
			slug: input.slug,
			title: input.title,
			titleEn: input.titleEn || undefined,
			description: input.description,
			descriptionEn: input.descriptionEn || undefined,
			date: input.date,
			tags: input.tags,
			coverImage: coverImagePath ? imagekitUrl(coverImagePath) : "",
			filePath: markdownPath,
		},
		html: parsedDraft.html,
		toc: parsedDraft.toc,
		sourceMarkdown: draftMarkdown,
		updatedAt: new Date().toISOString(),
	});
	await bumpBlogCacheVersion();

	return {
		slug: input.slug,
		status: "draft",
		version,
		markdownPath,
		coverImagePath,
		coverImageUrl: coverImagePath ? imagekitUrl(coverImagePath) : "",
		url: `/blog/${input.slug}`,
	};
}

async function upsertMongoDocument(doc: PostDocument): Promise<void> {
	const collection = await getMongoCollection<PostDocument>("post_documents");
	if (!collection) return;
	try {
		const { _id, ...body } = doc;
		await collection.replaceOne({ _id }, body, { upsert: true });
	} catch (error) {
		console.warn(
			"[mongo] 写入读模型失败：",
			error instanceof Error ? error.message : error,
		);
	}
}

async function warmDetailCache(
	slug: string,
	version: string,
	post: Record<string, unknown>,
): Promise<void> {
	const cacheVersion = await getBlogCacheVersion();
	if (!cacheVersion) return;
	await cacheSetJson(
		`blog:post:${slug}:v${cacheVersion}:s${BLOG_CACHE_SCHEMA}`,
		{ cacheSchema: BLOG_CACHE_SCHEMA, postVersion: version, post },
		3600,
	);
}

export interface MarkdownParseResult {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage?: string;
	coverPrompt?: string;
	content: string;
}

/** 解析导入的 Markdown 文件（frontmatter + 正文），缺失字段给出合理默认值 */
export function parseImportedMarkdown(
	raw: string,
	filename?: string,
): MarkdownParseResult {
	const { data, content } = matter(raw);
	const firstHeading =
		content.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
		content.match(/^##\s+(.+)$/m)?.[1]?.trim() ||
		"";
	const fallbackSlug = slugify(
		String(
			data.slug ||
				firstHeading ||
				filename?.replace(/\.md$/i, "") ||
				"untitled",
		),
	);
	const firstParagraph =
		content
			.split(/\n\s*\n/)
			.map((block) => block.replace(/^#+\s*/, "").trim())
			.find((block) => block && !block.startsWith("```")) || "";
	return {
		slug: slugify(String(data.slug || fallbackSlug || "untitled")),
		title: String(data.title || firstHeading || "未命名文章"),
		titleEn: data.titleEn ? String(data.titleEn) : undefined,
		description: String(
			data.description || firstParagraph.slice(0, 140) || "暂无摘要",
		),
		descriptionEn: data.descriptionEn ? String(data.descriptionEn) : undefined,
		date: normalizeDateValue(data.date),
		tags: normalizeTags(data.tags),
		coverImage: data.coverImage ? String(data.coverImage) : undefined,
		coverPrompt: data.coverPrompt ? String(data.coverPrompt) : undefined,
		content: content.trim(),
	};
}

/** 读取可编辑文章（所有者）：优先 Mongo 原文，其次 ImageKit 原文 */
export async function getEditablePost(
	slug: string,
): Promise<PostEditorInput | null> {
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug },
		include: {
			translations: true,
			tags: { include: { tag: true } },
		},
	});
	if (!post) return null;

	let sourceMarkdown = "";
	const collection = await getMongoCollection<PostDocument>("post_documents");
	if (collection) {
		try {
			const doc = await collection.findOne({ _id: slug });
			if (doc?.sourceMarkdown) sourceMarkdown = doc.sourceMarkdown;
		} catch {
			// ignore
		}
	}
	if (!sourceMarkdown && post.markdownPath) {
		const { fetchImageKitText } = await import(
			"#/features/media/imagekit.server"
		);
		sourceMarkdown = (await fetchImageKitText(post.markdownPath)) || "";
	}

	const en = post.translations.find((item) => item.locale === "en");
	const zh = post.translations.find((item) => item.locale === "zh-CN");

	if (sourceMarkdown) {
		const parsed = parseImportedMarkdown(sourceMarkdown);
		return {
			...parsed,
			slug: post.slug,
			title: parsed.title || zh?.title || post.title,
			titleEn: parsed.titleEn || en?.title || undefined,
			description: parsed.description || zh?.description || post.description,
			descriptionEn: parsed.descriptionEn || en?.description || undefined,
			date: normalizeDateValue(parsed.date || post.publishedDate),
			tags:
				parsed.tags.length > 0
					? parsed.tags
					: post.tags.map((item) => item.tag.slug),
			coverImage: parsed.coverImage || post.coverImagePath || undefined,
			status: post.status === PostStatus.PUBLISHED ? "published" : "draft",
		};
	}

	return {
		slug: post.slug,
		title: post.title,
		titleEn: en?.title || undefined,
		description: post.description,
		descriptionEn: en?.description || undefined,
		date: normalizeDateValue(post.publishedDate),
		tags: post.tags.map((item) => item.tag.slug),
		coverImage: post.coverImagePath || undefined,
		coverPrompt: undefined,
		status: post.status === PostStatus.PUBLISHED ? "published" : "draft",
		content: post.description,
	};
}

export async function listAdminPosts() {
	const prisma = getPrisma();
	const posts = await prisma.post.findMany({
		orderBy: [{ updatedAt: "desc" }],
		include: { translations: true, tags: { include: { tag: true } } },
	});
	return posts.map((post) => ({
		slug: post.slug,
		title: post.title,
		status: post.status === PostStatus.PUBLISHED ? "published" : "draft",
		date: normalizeDateValue(post.publishedDate),
		updatedAt: post.updatedAt.toISOString(),
		coverImage: post.coverImagePath ? imagekitUrl(post.coverImagePath) : "",
		viewCount: post.viewCount,
		tags: post.tags.map((item) => item.tag.slug),
	}));
}

export interface DeletePostResult {
	slug: string;
	deletedFiles: number;
	warnings: string[];
}

/**
 * 删除文章：清理 PostgreSQL（级联版本/翻译/标签）、媒体资产、
 * MongoDB 读模型、Redis 缓存版本，以及 ImageKit 上的 Markdown 与封面文件。
 * 外部存储清理失败不会回滚数据库删除，而是通过 warnings 返回。
 */
export async function deletePost(
	rawSlug: string,
): Promise<DeletePostResult | null> {
	const slug = rawSlug.trim().toLowerCase();
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug },
		include: { versions: true },
	});
	if (!post) return null;

	const assets = await prisma.mediaAsset.findMany({
		where: { ownerId: slug },
	});
	const warnings: string[] = [];

	await prisma.$transaction([
		prisma.post.delete({ where: { slug } }),
		prisma.mediaAsset.deleteMany({ where: { ownerId: slug } }),
	]);

	const collection = await getMongoCollection<PostDocument>("post_documents");
	if (collection) {
		try {
			await collection.deleteOne({ _id: slug });
		} catch (error) {
			warnings.push(
				`MongoDB 清理失败：${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}

	await bumpBlogCacheVersion();

	const fileIds = new Set<string>();
	for (const asset of assets) {
		if (asset.fileId) fileIds.add(asset.fileId);
	}
	for (const folder of [postMarkdownFolder(slug), blogCoverFolder(slug)]) {
		try {
			const ids = await listImageKitFolderFileIds(folder);
			for (const id of ids) fileIds.add(id);
		} catch (error) {
			warnings.push(
				`ImageKit 列表失败（${folder}）：${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
	const cleanup = await deleteImageKitFiles(Array.from(fileIds));
	if (cleanup.errors.length > 0) {
		warnings.push(...cleanup.errors);
	}

	return {
		slug,
		deletedFiles: cleanup.deleted.length,
		warnings,
	};
}

export { blogCoverPath, postMarkdownPath, normalizeImageKitPath };
