import { SiteRole } from "#/generated/prisma/client";
import { verifyCollabToken } from "#/modules/collab/application/collab-token.server";
import {
	type CollabTokenPayload,
	parseCollabDocumentName,
} from "#/modules/collab/contracts/collab";
import { getPrisma } from "#/server/db/prisma.server";

/** Hocuspocus 握手鉴权：校验签名令牌 + 文档名 + 数据库中的编辑权限 */
export async function authorizeCollabDocument(
	token: string,
	documentName: string,
): Promise<CollabTokenPayload> {
	const payload = verifyCollabToken(token);
	if (!payload) throw new Error("invalid collab token");
	const slug = parseCollabDocumentName(documentName);
	if (!slug || slug !== payload.slug) throw new Error("document mismatch");
	const prisma = getPrisma();
	const [user, post] = await Promise.all([
		prisma.user.findUnique({
			where: { id: payload.userId },
			select: { id: true, role: true },
		}),
		prisma.post.findUnique({
			where: { slug },
			select: {
				id: true,
				authorUserId: true,
				collaborators: {
					where: { userId: payload.userId },
					select: { userId: true },
				},
			},
		}),
	]);
	if (!user || !post) throw new Error("post or user not found");
	const isOwner = payload.isOwner || user.role === SiteRole.OWNER;
	const canEdit =
		isOwner ||
		post.authorUserId === payload.userId ||
		post.collaborators.length > 0;
	if (!canEdit) throw new Error("forbidden");
	return { ...payload, isOwner, login: payload.login || user.id };
}

export async function loadCollabState(
	slug: string,
): Promise<Uint8Array | null> {
	const row = await getPrisma().post.findUnique({
		where: { slug },
		select: { collabDocument: { select: { yjsState: true } } },
	});
	if (!row?.collabDocument?.yjsState) return null;
	return new Uint8Array(row.collabDocument.yjsState);
}

export async function saveCollabState(
	slug: string,
	state: Uint8Array,
	updatedByUserId?: string | null,
): Promise<void> {
	const prisma = getPrisma();
	const post = await prisma.post.findUnique({
		where: { slug },
		select: { id: true },
	});
	if (!post) return;
	const bytes = Buffer.from(state);
	await prisma.postCollabDocument.upsert({
		where: { postId: post.id },
		create: {
			postId: post.id,
			yjsState: bytes,
			updatedByUserId: updatedByUserId ?? null,
		},
		update: {
			yjsState: bytes,
			updatedByUserId: updatedByUserId ?? null,
		},
	});
}
