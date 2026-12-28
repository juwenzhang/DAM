import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
} from "@dam/contracts/auth/actor";
import { bumpBlogCacheVersion } from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { PostCollaboratorRole } from "@dam/server-kit/generated/prisma/client";
import { getEditablePostForActor } from "#/modules/blog/application/publish.service.server";
import { createNotification } from "#/modules/notifications/application/notification.service.server";

export interface InviteCollaboratorInput {
	slug: string;
	userId: string;
}

export interface InviteCollaboratorResult {
	invited: boolean;
	alreadyCollaborator: boolean;
	notificationCreated: boolean;
}

export interface CollaboratorMemberView {
	id: string;
	githubLogin: string;
	name: string;
	avatarUrl: string | null;
	role: "author" | "collaborator";
}

export interface CollaboratorCandidateView {
	id: string;
	githubLogin: string;
	name: string;
	avatarUrl: string | null;
}

export interface CollaboratorPanelView {
	canInvite: boolean;
	collaborators: CollaboratorMemberView[];
	candidates: CollaboratorCandidateView[];
}

const collaboratorUserSelect = {
	id: true,
	githubLogin: true,
	name: true,
	avatarUrl: true,
} as const;

/** 读取文章协作者列表与可邀请候选用户（站长或作者可看到候选列表） */
export async function getCollaboratorPanelForActor(
	slug: string,
	actor: Actor,
): Promise<CollaboratorPanelView> {
	assertSignedInActor(actor, "请先登录");
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug },
		select: {
			id: true,
			authorUserId: true,
			collaborators: {
				orderBy: { sortOrder: "asc" },
				select: {
					role: true,
					user: { select: collaboratorUserSelect },
				},
			},
			author: { select: collaboratorUserSelect },
		},
	});
	if (!post) throw new Error("文章不存在");
	const canInvite =
		actor.isOwner ||
		Boolean(actor.userId && actor.userId === post.authorUserId);
	if (!canInvite) {
		const editable = await getEditablePostForActor(slug, actor);
		if (!editable) throw new ActorForbiddenError("无权查看文章协作者");
	}
	const collaborators: CollaboratorMemberView[] = post.collaborators.map(
		(item) => ({
			id: item.user.id,
			githubLogin: item.user.githubLogin,
			name: item.user.name,
			avatarUrl: item.user.avatarUrl,
			role:
				item.role === PostCollaboratorRole.AUTHOR ? "author" : "collaborator",
		}),
	);
	if (
		post.author &&
		!collaborators.some((member) => member.id === post.author?.id)
	) {
		collaborators.unshift({
			id: post.author.id,
			githubLogin: post.author.githubLogin,
			name: post.author.name,
			avatarUrl: post.author.avatarUrl,
			role: "author",
		});
	}
	const memberIds = new Set(collaborators.map((member) => member.id));
	if (post.authorUserId) memberIds.add(post.authorUserId);

	let candidates: CollaboratorCandidateView[] = [];
	if (canInvite) {
		const users = await prisma.user.findMany({
			where: { id: { notIn: Array.from(memberIds) } },
			orderBy: { createdAt: "desc" },
			take: 40,
			select: collaboratorUserSelect,
		});
		candidates = users;
	}
	return { canInvite, collaborators, candidates };
}

/** 站长或文章作者邀请站点用户协作编辑；写入 PostCollaborator 并复用 Outbox 发通知邮件 */
export async function invitePostCollaboratorForActor(
	input: InviteCollaboratorInput,
	actor: Actor,
): Promise<InviteCollaboratorResult> {
	assertSignedInActor(actor, "请先登录");
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug: input.slug },
		select: { id: true, slug: true, title: true, authorUserId: true },
	});
	if (!post) throw new Error("文章不存在");
	const canInvite =
		actor.isOwner ||
		Boolean(actor.userId && post.authorUserId === actor.userId);
	if (!canInvite) {
		throw new ActorForbiddenError("仅站长或文章作者可以邀请协作者");
	}
	if (post.authorUserId === input.userId) {
		throw new Error("作者已经是文章所有者，无需重复邀请");
	}
	const target = await prisma.user.findUnique({
		where: { id: input.userId },
		select: { id: true, name: true, githubLogin: true },
	});
	if (!target) throw new Error("受邀用户不存在");

	const existing = await prisma.postCollaborator.findUnique({
		where: { postId_userId: { postId: post.id, userId: target.id } },
		select: { userId: true },
	});
	if (existing) {
		return {
			invited: false,
			alreadyCollaborator: true,
			notificationCreated: false,
		};
	}

	const collaboratorCount = await prisma.postCollaborator.count({
		where: { postId: post.id },
	});
	await prisma.postCollaborator.create({
		data: {
			postId: post.id,
			userId: target.id,
			role: PostCollaboratorRole.COLLABORATOR,
			sortOrder: collaboratorCount,
		},
	});

	let notificationCreated = false;
	try {
		const notification = await createNotification({
			recipientUserId: target.id,
			type: "POST_COLLABORATOR_INVITED",
			title: `你被邀请协作文章《${post.title}》`,
			body: `${actor.name || actor.login || "文章作者"} 邀请你一起编辑这篇文章，点击链接进入编辑页。`,
			link: `/blog/edit/${post.slug}`,
			actorUserId: actor.userId ?? null,
			postId: post.id,
			metadata: { slug: post.slug },
			dedupeKey: `post-collaborator-invited:${post.id}:${target.id}`,
		});
		notificationCreated = Boolean(notification);
	} catch (error) {
		console.warn(
			"[collaborator] 邀请通知写入失败：",
			error instanceof Error ? error.message : error,
		);
	}

	await bumpBlogCacheVersion().catch(() => {});
	return {
		invited: true,
		alreadyCollaborator: false,
		notificationCreated,
	};
}
