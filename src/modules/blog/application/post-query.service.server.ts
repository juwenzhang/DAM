import type { Actor } from "#/modules/auth/contracts/actor";
import type { Post, PostMeta } from "#/modules/blog/contracts/post";
import {
	findPostForViewer,
	findPublishedPost,
	listPublishedPosts,
	recordPostView,
} from "#/modules/blog/infrastructure/post.repository.server";
import {
	type BlogSearchParams,
	type BlogSearchResult,
	searchPublicPosts,
} from "#/modules/blog/infrastructure/search.repository.server";
import {
	getHotSearchTerms,
	type HotSearchTerm,
	recordSearchTerm,
} from "#/modules/blog/infrastructure/search-terms.repository.server";

/** 公开文章列表（所有 Actor 可见的已发布文章） */
export async function listBlogPosts(_actor: Actor): Promise<PostMeta[]> {
	return listPublishedPosts();
}

/** 按 Actor 可见性读取文章详情（私有文章仅站长 / 作者可见） */
export async function findBlogPostForActor(
	slug: string,
	actor: Actor,
): Promise<Post | null> {
	return findPostForViewer(slug, {
		isOwner: actor.isOwner,
		userId: actor.userId ?? null,
	});
}

/** 读取已发布公开文章（分享、MCP 公开读取等仅面向公开内容的场景） */
export async function findPublishedBlogPostForActor(
	slug: string,
	_actor: Actor,
): Promise<Post | null> {
	return findPublishedPost(slug);
}

export async function recordBlogPostViewForActor(
	slug: string,
	_actor: Actor,
): Promise<number | null> {
	return recordPostView(slug);
}

export async function searchBlogPostsForActor(
	params: BlogSearchParams,
	_actor: Actor,
): Promise<BlogSearchResult> {
	return searchPublicPosts(params);
}

export async function getHotSearchTermsForActor(
	limit: number,
	_actor: Actor,
): Promise<HotSearchTerm[]> {
	return getHotSearchTerms(limit);
}

export async function recordBlogSearchTermForActor(
	term: string,
	_actor: Actor,
): Promise<{ recorded: boolean; hotTerms: HotSearchTerm[] }> {
	const result = await recordSearchTerm(term);
	return {
		...result,
		hotTerms: result.recorded ? await getHotSearchTerms() : [],
	};
}
