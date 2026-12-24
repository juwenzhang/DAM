import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
} from "#/modules/auth/contracts/actor";
import { getEditablePostForActor } from "#/modules/blog/application/publish.service.server";
import {
	getCollabTokenSecret,
	getCollabWsUrl,
	signCollabToken,
} from "#/modules/collab/application/collab-token.server";
import { collabDocumentName } from "#/modules/collab/contracts/collab";

export type CollabSessionResult =
	| {
			enabled: true;
			url: string;
			token: string;
			documentName: string;
	  }
	| {
			enabled: false;
			reason: "collab_not_configured";
	  };

/** 为可编辑该文章的用户签发短时 WebSocket 握手令牌；未配置 Railway 协作服务时降级禁用 */
export async function createCollabSessionForActor(
	slug: string,
	actor: Actor,
): Promise<CollabSessionResult> {
	assertSignedInActor(actor, "请先登录");
	const post = await getEditablePostForActor(slug, actor);
	if (!post) throw new ActorForbiddenError("无权协作编辑这篇文章");
	if (!actor.userId) throw new ActorForbiddenError("当前用户未关联站点账号");
	const url = getCollabWsUrl();
	const secret = getCollabTokenSecret();
	if (!url || !secret) {
		return { enabled: false, reason: "collab_not_configured" };
	}
	const token = signCollabToken(
		{
			slug,
			userId: actor.userId,
			login: actor.login || actor.name || actor.userId,
			isOwner: actor.isOwner,
		},
		{ secret },
	);
	return {
		enabled: true,
		url,
		token,
		documentName: collabDocumentName(slug),
	};
}
