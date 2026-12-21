import { PostStatus, PostVisibility } from "#/generated/prisma/client";
import { getPrisma } from "#/lib/prisma.server";
import type { PostCollaboratorView, PostMeta } from "./index";
import { mapPostToMeta, postInclude } from "./repository";

export interface BlogSearchParams {
	q?: string;
	tag?: string;
	collaborator?: string;
	limit?: number;
	offset?: number;
}

export interface BlogFilterOptionCollaborator {
	login: string;
	name: string;
	avatarUrl: string | null;
}

export interface BlogSearchResult {
	posts: PostMeta[];
	total: number;
	totalPublished: number;
	tags: string[];
	collaborators: BlogFilterOptionCollaborator[];
	query: {
		q: string;
		tag: string;
		collaborator: string;
	};
}

export async function searchPublicPosts(
	params: BlogSearchParams = {},
): Promise<BlogSearchResult> {
	const prisma = getPrisma();
	const q = params.q?.trim() ?? "";
	const tag = params.tag?.trim().toLowerCase() ?? "";
	const collaborator = params.collaborator?.trim().toLowerCase() ?? "";
	const keyword = q.toLowerCase();
	const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
	const offset = Math.max(params.offset ?? 0, 0);

	const baseWhere = {
		status: PostStatus.PUBLISHED,
		visibility: PostVisibility.PUBLIC,
	} as const;

	const where = {
		...baseWhere,
		...(tag ? { tags: { some: { tag: { slug: tag } } } } : {}),
		...(collaborator
			? {
					collaborators: {
						some: { user: { githubLogin: collaborator } },
					},
				}
			: {}),
		...(keyword
			? {
					OR: [
						{ title: { contains: keyword, mode: "insensitive" as const } },
						{
							description: { contains: keyword, mode: "insensitive" as const },
						},
						{
							searchText: { contains: keyword, mode: "insensitive" as const },
						},
					],
				}
			: {}),
	};

	const [posts, total, totalPublished, tagRows, collaboratorRows] =
		await Promise.all([
			prisma.post.findMany({
				where,
				orderBy: [{ publishedDate: "desc" }, { createdAt: "desc" }],
				skip: offset,
				take: limit,
				include: postInclude,
			}),
			prisma.post.count({ where }),
			prisma.post.count({ where: baseWhere }),
			prisma.tag.findMany({
				where: {
					posts: {
						some: {
							post: {
								status: PostStatus.PUBLISHED,
								visibility: PostVisibility.PUBLIC,
							},
						},
					},
				},
				orderBy: { slug: "asc" },
				select: { slug: true },
			}),
			prisma.user.findMany({
				where: {
					collaborators: {
						some: {
							post: {
								status: PostStatus.PUBLISHED,
								visibility: PostVisibility.PUBLIC,
							},
						},
					},
				},
				orderBy: { githubLogin: "asc" },
				select: { githubLogin: true, name: true, avatarUrl: true },
			}),
		]);

	return {
		posts: posts.map(mapPostToMeta),
		total,
		totalPublished,
		tags: tagRows.map((row) => row.slug),
		collaborators: collaboratorRows.map((row) => ({
			login: row.githubLogin,
			name: row.name,
			avatarUrl: row.avatarUrl,
		})),
		query: { q, tag, collaborator },
	};
}

export type { PostCollaboratorView };
