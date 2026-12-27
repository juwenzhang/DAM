import type { Actor } from "#/modules/auth/contracts/actor";

export interface RouteHandlerContext {
	request: Request;
	params?: Record<string, string>;
}

export type RouteHandler = (ctx: RouteHandlerContext) => Promise<Response>;

export function getRouteHandlers(route: unknown): Record<string, RouteHandler> {
	const candidate = route as {
		options?: { server?: { handlers?: Record<string, RouteHandler> } };
	};
	const handlers = candidate.options?.server?.handlers;
	if (!handlers) throw new Error("Route 未暴露 server handlers");
	return handlers;
}

export async function readJson(
	response: Response,
): Promise<Record<string, unknown>> {
	return (await response.json()) as Record<string, unknown>;
}

export const ownerActor: Actor = {
	kind: "viewer",
	userId: "owner-1",
	login: "luhanxin",
	name: "luhanxin",
	isOwner: true,
	isPrimaryOwner: true,
	permissions: [],
};

export const standardViewer: Actor = {
	kind: "viewer",
	userId: "user-1",
	login: "alice",
	name: "Alice",
	isOwner: false,
	isPrimaryOwner: false,
	permissions: ["posts:write"],
};

export function makeApiKeyActor(permissions: string[]): Actor {
	return {
		kind: "api-key",
		userId: "user-2",
		identityId: "gh-2",
		login: "bob",
		name: "Bob",
		isOwner: false,
		isPrimaryOwner: false,
		permissions,
		tokenId: "key-1",
	};
}

export function emptyActor(): Actor {
	return {
		kind: "anonymous",
		isOwner: false,
		isPrimaryOwner: false,
		permissions: [],
	};
}
