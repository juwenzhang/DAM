import { createHash } from "node:crypto";
import matter from "gray-matter";
import { z } from "zod";
import {
	PostCollaboratorRole,
	PostStatus,
	PostVisibility,
} from "#/generated/prisma/client";
import { formatDateInTimeZone } from "#/lib/date";
import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
	hasActorPermission,
} from "#/modules/auth/contracts/actor";
import type {
	DeletePostResult,
	MarkdownParseResult,
	PostEditorInput,
	PostEditorStatus,
	PostEditorVisibility,
	PublishResult,
} from "#/modules/blog/contracts/post";
import { BLOG_CACHE_SCHEMA, type TocItem } from "#/modules/blog/domain/post";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";
import {
	blogCoverFolder,
	blogCoverPath,
	imagekitUrl,
	isImageKitPath,
	normalizeImageKitPath,
	postMarkdownFolder,
	postMarkdownPath,
} from "#/modules/media/domain/imagekit-paths";
import { generateCoverBuffer } from "#/modules/media/infrastructure/cover.server";
import {
	deleteImageKitFiles,
	listImageKitFolderFileIds,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import {
	bumpBlogCacheVersion,
	cacheSetJson,
	getBlogCacheVersion,
} from "#/server/cache/redis.server";
import { getMongoCollection } from "#/server/db/mongo.server";
import { getPrisma } from "#/server/db/prisma.server";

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
	status: z.enum(["draft", "pending_review", "published"]),
	visibility: z.enum(["public", "private"]).optional(),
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

export function buildSearchText(input: {
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	tags: string[];
	content: string;
}): string {
	const plain = input.content
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/`[^`]*`/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[#>*_~\-|]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return [
		input.title,
		input.titleEn ?? "",
		input.description,
		input.descriptionEn ?? "",
		input.tags.join(" "),
		plain,
	]
		.join(" ")
		.slice(0, 20_000);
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
	if (input.visibility === "private") data.visibility = "private";
	return {
		source: matter.stringify(input.content.trim(), data),
		format: "yaml",
	};
}

export interface PublishOptions {
	/** 迁移旧文章时传入本地封面图 Buffer，直接上传 ImageKit */
	coverBuffer?: Buffer;
	/** 当前操作者（显式传入，application 不读取 Cookie / Token） */
	actor: Actor;
	/** 覆盖协作者列表（users.id 数组）；不传则保留原状 */
	collaboratorUserIds?: string[];
}

// 兼容旧导入路径：类型事实源位于 contracts/post.ts
export type {
	DeletePostResult,
	MarkdownParseResult,
	PostEditorInput,
	PostEditorStatus,
	PostEditorVisibility,
	PublishResult,
} from "#/modules/blog/contracts/post";

interface PostDocument {
	_id: string;
	slug: string;
	version: string;
	contentHash: string;
	status: "draft" | "pending_review" | "published";
	visibility?: "public" | "private";
	meta: Record<string, unknown>;
	html: string;
	toc: TocItem[];
	sourceMarkdown: string;
	updatedAt: string;
}

function mapStatus(status: PostStatus): PostEditorStatus {
	if (status === PostStatus.PUBLISHED) return "published";
	if (status === PostStatus.PENDING_REVIEW) return "pending_review";
	return "draft";
}

function mapVisibility(
	visibility: PostVisibility | null | undefined,
): PostEditorVisibility {
	return visibility === PostVisibility.PRIVATE ? "private" : "public";
}

function toPrismaVisibility(visibility: PostEditorVisibility): PostVisibility {
	return visibility === "private"
		? PostVisibility.PRIVATE
		: PostVisibility.PUBLIC;
}

async function syncCollaborators(
	postId: string,
	authorUserId: string | null,
	collaboratorUserIds?: string[],
): Promise<void> {
	const prisma = getPrisma();
	const finalAuthorId = authorUserId || null;
	if (finalAuthorId) {
		await prisma.postCollaborator.upsert({
			where: { postId_userId: { postId, userId: finalAuthorId } },
			create: {
				postId,
				userId: finalAuthorId,
				role: PostCollaboratorRole.AUTHOR,
				sortOrder: 0,
			},
			update: { role: PostCollaboratorRole.AUTHOR },
		});
	}
	if (collaboratorUserIds !== undefined) {
		const uniqueIds = Array.from(new Set(collaboratorUserIds)).filter(
			(id) => id && id !== finalAuthorId,
		);
		await prisma.postCollaborator.deleteMany({
			where: { postId, role: PostCollaboratorRole.COLLABORATOR },
		});
		if (uniqueIds.length > 0) {
			await prisma.postCollaborator.createMany({
				data: uniqueIds.map((userId, index) => ({
					postId,
					userId,
					role: PostCollaboratorRole.COLLABORATOR,
					sortOrder: index + 1,
				})),
				skipDuplicates: true,
			});
		}
	}
}

async function syncOwnershipOnFastPath(
	postId: string,
	existingAuthorUserId: string | null,
	authorUserId: string | null,
	options: PublishOptions,
): Promise<void> {
	const needsAuthorFix = !existingAuthorUserId && Boolean(authorUserId);
	const needsCollabSync =
		options.collaboratorUserIds !== undefined || needsAuthorFix;
	if (!needsAuthorFix && !needsCollabSync) return;
	const prisma = getPrisma();
	if (needsAuthorFix && authorUserId) {
		await prisma.post.update({
			where: { id: postId },
			data: { authorUserId },
		});
	}
	await syncCollaborators(postId, authorUserId, options.collaboratorUserIds);
	await bumpBlogCacheVersion();
}

export async function publishPost(
	rawInput: PostEditorInput,
	options: PublishOptions,
): Promise<PublishResult> {
	assertSignedInActor(options.actor, "请先登录后再保存文章");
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
	const visibility: PostEditorVisibility =
		input.visibility === "private"
			? "private"
			: input.visibility === "public"
				? "public"
				: existing
					? mapVisibility(existing.visibility)
					: "public";
	const authorUserId =
		existing?.authorUserId ??
		rawInput.authorUserId ??
		options.actor.userId ??
		null;
	const searchText = buildSearchText(input);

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
			visibility,
		}),
	);

	let coverImagePath: string | null = input.coverImage || null;
	let coverFileId: string | undefined;
	let coverSource: PublishResult["coverSource"];
	let markdownPath: string | null = existing?.markdownPath ?? null;
	let version = "";

	if (input.status === "published" && visibility === "public") {
		let coverBuffer: Buffer | null = options.coverBuffer ?? null;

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

		if (
			existing?.status === PostStatus.PUBLISHED &&
			existing.visibility === PostVisibility.PUBLIC &&
			existing.markdownPath &&
			existing.markdownVersion &&
			existing.coverImagePath &&
			coverImagePath === existing.coverImagePath &&
			!coverBuffer
		) {
			const candidateHash = sha256(buildMarkdown(input, coverImagePath).source);
			if (existing.contentHash === candidateHash) {
				await syncOwnershipOnFastPath(
					existing.id,
					existing.authorUserId,
					authorUserId,
					options,
				);
				return {
					slug: input.slug,
					status: "published",
					visibility: "public",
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

		if (
			existing?.status === PostStatus.PUBLISHED &&
			existing.visibility === PostVisibility.PUBLIC &&
			existing.markdownVersion === version &&
			existing.markdownPath === postMarkdownPath(input.slug, version) &&
			existing.coverImagePath &&
			(!coverBuffer ||
				existing.coverImagePath === blogCoverPath(input.slug, version)) &&
			existing.contentHash ===
				sha256(buildMarkdown(input, existing.coverImagePath).source)
		) {
			await syncOwnershipOnFastPath(
				existing.id,
				existing.authorUserId,
				authorUserId,
				options,
			);
			return {
				slug: input.slug,
				status: "published",
				visibility: "public",
				version: existing.markdownVersion,
				markdownPath: existing.markdownPath,
				coverImagePath: existing.coverImagePath,
				coverImageUrl: imagekitUrl(existing.coverImagePath),
				coverSource,
				url: `/blog/${input.slug}`,
			};
		}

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
				visibility: PostVisibility.PUBLIC,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: finalMarkdownPath,
				markdownVersion: version,
				contentHash,
				publishedAt,
				authorUserId,
				searchText,
				submittedByUserId: null,
				submittedAt: null,
				translations: { create: publishedTranslations },
				tags: { create: publishedTagCreates },
			},
			update: {
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PUBLIC,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: finalMarkdownPath,
				markdownVersion: version,
				contentHash,
				publishedAt,
				authorUserId,
				searchText,
				submittedByUserId: null,
				submittedAt: null,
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
		await syncCollaborators(post.id, authorUserId, options.collaboratorUserIds);

		await upsertMongoDocument({
			_id: input.slug,
			slug: input.slug,
			version,
			contentHash,
			status: "published",
			visibility: "public",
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
			visibility: "public",
			version,
			markdownPath,
			coverImagePath,
			coverImageUrl: coverImagePath ? imagekitUrl(coverImagePath) : "",
			coverSource,
			url: `/blog/${input.slug}`,
		};
	}

	if (input.status === "published" && visibility === "private") {
		// 私有发布：不上传公开 ImageKit CDN；原文保存在 MongoDB，详情仅 owner/author 可读
		const safeCover =
			coverImagePath && /^https?:\/\//i.test(coverImagePath)
				? coverImagePath
				: null;
		coverImagePath = safeCover;
		version = buildVersion(
			`${contentFingerprint}\nprivate:${coverImagePath || ""}`,
		);
		const { source } = buildMarkdown(input, coverImagePath || "");
		const contentHash = sha256(source);
		const parsedDoc = await parseMarkdown(source);
		const publishedAt = existing?.publishedAt ?? new Date();

		const privateTranslations = [
			{
				locale: "zh-CN",
				title: input.title,
				description: input.description,
			},
		];
		if (input.titleEn || input.descriptionEn) {
			privateTranslations.push({
				locale: "en",
				title: input.titleEn || input.title,
				description: input.descriptionEn || input.description,
			});
		}
		const privateTagCreates = input.tags.map((tagSlug) => ({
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
				visibility: PostVisibility.PRIVATE,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: null,
				markdownVersion: version,
				contentHash,
				publishedAt,
				authorUserId,
				searchText,
				translations: { create: privateTranslations },
				tags: { create: privateTagCreates },
			},
			update: {
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PRIVATE,
				title: input.title,
				description: input.description,
				publishedDate: new Date(`${input.date}T00:00:00.000Z`),
				coverImagePath,
				markdownPath: null,
				markdownVersion: version,
				contentHash,
				publishedAt,
				authorUserId,
				searchText,
				translations: { deleteMany: {}, create: privateTranslations },
				tags: { deleteMany: {}, create: privateTagCreates },
			},
		});
		await syncCollaborators(post.id, authorUserId, options.collaboratorUserIds);

		// 切为私有：撤销已有公开分享令牌
		await prisma.postShareToken
			.updateMany({
				where: { postId: post.id, revokedAt: null },
				data: { revokedAt: new Date() },
			})
			.catch(() => {});

		await upsertMongoDocument({
			_id: input.slug,
			slug: input.slug,
			version,
			contentHash,
			status: "published",
			visibility: "private",
			meta: {
				slug: input.slug,
				title: input.title,
				titleEn: input.titleEn || undefined,
				description: input.description,
				descriptionEn: input.descriptionEn || undefined,
				date: input.date,
				tags: input.tags,
				coverImage: coverImagePath || "",
				filePath: undefined,
			},
			html: parsedDoc.html,
			toc: parsedDoc.toc,
			sourceMarkdown: source,
			updatedAt: new Date().toISOString(),
		});

		// 清理曾经公开上传的 ImageKit 资源（公开转私有时的安全兜底）
		const oldAssets = await prisma.mediaAsset.findMany({
			where: { ownerId: input.slug },
		});
		if (oldAssets.length > 0) {
			const ids = oldAssets
				.map((asset) => asset.fileId)
				.filter((id): id is string => Boolean(id));
			await deleteImageKitFiles(ids).catch(() => {});
			await prisma.mediaAsset
				.deleteMany({ where: { ownerId: input.slug } })
				.catch(() => {});
		}

		await bumpBlogCacheVersion();

		return {
			slug: input.slug,
			status: "published",
			visibility: "private",
			version,
			markdownPath: null,
			coverImagePath,
			coverImageUrl: coverImagePath ? imagekitUrl(coverImagePath) : "",
			coverSource: coverImagePath ? "provided" : undefined,
			url: `/blog/${input.slug}`,
		};
	}

	// 草稿 / 待审核：不上传 ImageKit 公开目录，原文保存在 MongoDB
	const mongoStatus: "draft" | "pending_review" =
		input.status === "pending_review" ? "pending_review" : "draft";
	const workingMarkdown = buildMarkdown(input, coverImagePath || "").source;
	const workingHash = createHash("sha256")
		.update(workingMarkdown)
		.digest("hex");
	version = `${mongoStatus === "pending_review" ? "pending" : "draft"}-${buildVersion(workingMarkdown)}`;
	const parsedWorking = await parseMarkdown(workingMarkdown);
	const prismaStatus =
		mongoStatus === "pending_review"
			? PostStatus.PENDING_REVIEW
			: PostStatus.DRAFT;

	const workingTranslations = [
		{
			locale: "zh-CN",
			title: input.title,
			description: input.description,
		},
	];
	if (input.titleEn || input.descriptionEn) {
		workingTranslations.push({
			locale: "en",
			title: input.titleEn || input.title,
			description: input.descriptionEn || input.description,
		});
	}
	const workingTagCreates = input.tags.map((tagSlug) => ({
		tag: {
			connectOrCreate: {
				where: { slug: tagSlug },
				create: { slug: tagSlug },
			},
		},
	}));
	const now = new Date();

	const post = await prisma.post.upsert({
		where: { slug: input.slug },
		create: {
			slug: input.slug,
			status: prismaStatus,
			visibility: toPrismaVisibility(visibility),
			title: input.title,
			description: input.description,
			publishedDate: new Date(`${input.date}T00:00:00.000Z`),
			coverImagePath,
			markdownPath: null,
			markdownVersion: version,
			contentHash: workingHash,
			publishedAt: null,
			authorUserId,
			searchText,
			submittedByUserId:
				mongoStatus === "pending_review"
					? (options.actor.userId ?? null)
					: null,
			submittedAt: mongoStatus === "pending_review" ? now : null,
			reviewNote:
				mongoStatus === "pending_review" ? null : existing?.reviewNote,
			translations: { create: workingTranslations },
			tags: { create: workingTagCreates },
		},
		update: {
			status: prismaStatus,
			visibility: toPrismaVisibility(visibility),
			title: input.title,
			description: input.description,
			publishedDate: new Date(`${input.date}T00:00:00.000Z`),
			coverImagePath,
			markdownVersion: version,
			contentHash: workingHash,
			authorUserId,
			searchText,
			...(mongoStatus === "pending_review"
				? {
						submittedByUserId: options.actor.userId ?? null,
						submittedAt: now,
						reviewNote: null,
						reviewedByUserId: null,
						reviewedAt: null,
					}
				: {}),
			translations: { deleteMany: {}, create: workingTranslations },
			tags: { deleteMany: {}, create: workingTagCreates },
		},
	});
	await syncCollaborators(post.id, authorUserId, options.collaboratorUserIds);

	await upsertMongoDocument({
		_id: input.slug,
		slug: input.slug,
		version,
		contentHash: workingHash,
		status: mongoStatus,
		visibility,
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
		html: parsedWorking.html,
		toc: parsedWorking.toc,
		sourceMarkdown: workingMarkdown,
		updatedAt: new Date().toISOString(),
	});
	await bumpBlogCacheVersion();

	return {
		slug: input.slug,
		status: mongoStatus,
		visibility,
		version,
		markdownPath,
		coverImagePath,
		coverImageUrl: coverImagePath ? imagekitUrl(coverImagePath) : "",
		url: `/blog/${input.slug}`,
	};
}

export async function upsertMongoDocument(doc: PostDocument): Promise<void> {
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
		visibility:
			data.visibility === "private"
				? "private"
				: data.visibility === "public"
					? "public"
					: undefined,
		content: content.trim(),
	};
}

/** 读取可编辑文章（站长 / 作者）：优先 Mongo 原文，其次 ImageKit 原文 */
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
			"#/modules/media/infrastructure/imagekit.server"
		);
		sourceMarkdown = (await fetchImageKitText(post.markdownPath)) || "";
	}

	const en = post.translations.find((item) => item.locale === "en");
	const zh = post.translations.find((item) => item.locale === "zh-CN");
	const status = mapStatus(post.status);
	const visibility = mapVisibility(post.visibility);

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
			status,
			visibility,
			authorUserId: post.authorUserId,
			submittedByUserId: post.submittedByUserId,
			submittedAt: post.submittedAt?.toISOString() ?? null,
			reviewNote: post.reviewNote,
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
		status,
		visibility,
		authorUserId: post.authorUserId,
		submittedByUserId: post.submittedByUserId,
		submittedAt: post.submittedAt?.toISOString() ?? null,
		reviewNote: post.reviewNote,
		content: post.description,
	};
}

/** 按 Actor 权限读取可编辑文章：站长 / posts:read_draft / 作者本人 / 协作者 */
export async function getEditablePostForActor(
	slug: string,
	actor: Actor,
): Promise<PostEditorInput | null> {
	const prisma = getPrisma();
	const meta = await prisma.post.findUnique({
		where: { slug },
		select: {
			authorUserId: true,
			collaborators: {
				where: { userId: actor.userId ?? "" },
				select: { userId: true },
			},
		},
	});
	if (!meta) return null;
	const canRead =
		hasActorPermission(actor, "posts:read_draft") ||
		(Boolean(actor.userId) &&
			(meta.authorUserId === actor.userId || meta.collaborators.length > 0));
	if (!canRead) return null;
	return getEditablePost(slug);
}

/** 作者 / 站长切换文章可见性（非站长不能直接公开） */
export async function setPostVisibilityForActor(
	input: { slug: string; visibility: PostEditorVisibility },
	actor: Actor,
): Promise<PublishResult> {
	assertSignedInActor(actor, "请先登录");
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug: input.slug },
		select: { authorUserId: true },
	});
	if (!post) throw new Error("文章不存在");
	const isAuthor = Boolean(actor.userId) && post.authorUserId === actor.userId;
	if (!actor.isOwner && !isAuthor) {
		throw new ActorForbiddenError("只能管理自己的文章");
	}
	if (!actor.isOwner && input.visibility === "public") {
		throw new ActorForbiddenError("公开文章需要站长审核发布，请先提交审核");
	}
	const editable = await getEditablePost(input.slug);
	if (!editable) throw new Error("文章不存在");
	return publishPost(
		{ ...editable, status: "published", visibility: input.visibility },
		{ actor },
	);
}

/** 校验当前 Actor 是否可保存 / 新建该 slug 的文章，并返回归属信息 */
export async function assertCanSavePost(
	actor: Actor,
	slug: string,
): Promise<{ existingAuthorUserId: string | null }> {
	assertSignedInActor(actor, "请先登录");
	const prisma = getPrisma();
	const existing = await prisma.post.findUnique({
		where: { slug },
		select: {
			authorUserId: true,
			collaborators: {
				where: { userId: actor.userId ?? "" },
				select: { userId: true },
			},
		},
	});
	const isCollaborator = Boolean(
		actor.userId && existing && existing.collaborators.length > 0,
	);
	if (!hasActorPermission(actor, "posts:write") && !isCollaborator) {
		throw new ActorForbiddenError(
			"需要 posts:write 权限，且只能编辑自己的文章",
		);
	}
	if (
		!actor.isOwner &&
		existing &&
		existing.authorUserId !== actor.userId &&
		!isCollaborator
	) {
		throw new ActorForbiddenError(
			"需要 posts:write 权限，且只能编辑自己的文章",
		);
	}
	return { existingAuthorUserId: existing?.authorUserId ?? null };
}

const adminPostInclude = {
	translations: true,
	tags: { include: { tag: true } },
	collaborators: {
		orderBy: { sortOrder: "asc" as const },
		include: {
			user: {
				select: { githubLogin: true, name: true, avatarUrl: true },
			},
		},
	},
};

function mapAdminPost(post: {
	slug: string;
	title: string;
	status: PostStatus;
	visibility: PostVisibility;
	publishedDate: Date;
	updatedAt: Date;
	coverImagePath: string | null;
	viewCount: number;
	authorUserId: string | null;
	submittedByUserId: string | null;
	submittedAt: Date | null;
	reviewNote: string | null;
	tags: Array<{ tag: { slug: string } }>;
	collaborators: Array<{
		role: PostCollaboratorRole;
		user: { githubLogin: string; name: string; avatarUrl: string | null };
	}>;
}) {
	return {
		slug: post.slug,
		title: post.title,
		status: mapStatus(post.status),
		visibility: mapVisibility(post.visibility),
		date: normalizeDateValue(post.publishedDate),
		updatedAt: post.updatedAt.toISOString(),
		coverImage: post.coverImagePath ? imagekitUrl(post.coverImagePath) : "",
		viewCount: post.viewCount,
		tags: post.tags.map((item) => item.tag.slug),
		authorUserId: post.authorUserId,
		submittedByUserId: post.submittedByUserId,
		submittedAt: post.submittedAt?.toISOString() ?? null,
		reviewNote: post.reviewNote,
		collaborators: post.collaborators.map((row) => ({
			login: row.user.githubLogin,
			name: row.user.name,
			avatarUrl: row.user.avatarUrl,
			role:
				row.role === PostCollaboratorRole.AUTHOR
					? ("author" as const)
					: ("collaborator" as const),
		})),
	};
}

export async function listAdminPosts(actor: Actor) {
	if (!hasActorPermission(actor, "posts:read_draft")) {
		throw new ActorForbiddenError("缺少权限：posts:read_draft");
	}
	const prisma = getPrisma();
	const posts = await prisma.post.findMany({
		orderBy: [{ updatedAt: "desc" }],
		include: adminPostInclude,
	});
	return posts.map(mapAdminPost);
}

export async function listPostsForUser(actor: Actor) {
	assertSignedInActor(actor, "请先登录");
	const userId = actor.userId;
	if (!userId) throw new ActorForbiddenError("当前用户未关联站点账号");
	const prisma = getPrisma();
	const posts = await prisma.post.findMany({
		where: {
			OR: [{ authorUserId: userId }, { collaborators: { some: { userId } } }],
		},
		orderBy: [{ updatedAt: "desc" }],
		include: adminPostInclude,
	});
	return posts.map(mapAdminPost);
}

export async function deletePost(
	rawSlug: string,
	actor: Actor,
): Promise<DeletePostResult | null> {
	assertSignedInActor(actor, "请先登录");
	const slug = rawSlug.trim().toLowerCase();
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug },
		include: { versions: true },
	});
	if (!post) return null;

	const canDeleteAny =
		actor.isOwner || hasActorPermission(actor, "posts:delete");
	if (!canDeleteAny) {
		if (!actor.userId || post.authorUserId !== actor.userId) {
			throw new ActorForbiddenError("只能删除自己的文章");
		}
		if (
			post.status === PostStatus.PUBLISHED &&
			post.visibility === PostVisibility.PUBLIC
		) {
			throw new ActorForbiddenError(
				"已公开文章需要站长或 posts:delete 权限才能删除",
			);
		}
	}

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
