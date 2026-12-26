import { describe, expect, test } from "@rstest/core";
import {
	type Actor,
	ActorForbiddenError,
	ANONYMOUS_ACTOR,
	actorDisplayName,
	assertActorPermission,
	assertOwnerActor,
	assertPrimaryOwnerActor,
	assertSignedInActor,
	hasActorPermission,
	isPrimaryOwnerActor,
	isSignedInActor,
	requireActorUserId,
} from "#/modules/auth/contracts/actor";

const owner: Actor = {
	kind: "viewer",
	userId: "user-1",
	login: "luhanxin",
	name: "luhanxin",
	isOwner: true,
	isPrimaryOwner: true,
	permissions: [],
};

const promotedOwner: Actor = {
	...owner,
	userId: "user-2",
	isPrimaryOwner: false,
};

const viewer: Actor = {
	kind: "viewer",
	userId: "user-3",
	isOwner: false,
	isPrimaryOwner: false,
	permissions: ["blog:write"],
};

describe("actor predicates", () => {
	test("identify signed-in actors", () => {
		expect(isSignedInActor(ANONYMOUS_ACTOR)).toBe(false);
		expect(isSignedInActor(viewer)).toBe(true);
		expect(isSignedInActor({ ...owner, userId: undefined })).toBe(true);
	});

	test("validate primary owner", () => {
		expect(isPrimaryOwnerActor(owner)).toBe(true);
		expect(isPrimaryOwnerActor(promotedOwner)).toBe(false);
		expect(isPrimaryOwnerActor(ANONYMOUS_ACTOR)).toBe(false);
		expect(isPrimaryOwnerActor(viewer)).toBe(false);
	});

	test("resolve permissions with wildcard and owner bypass", () => {
		expect(hasActorPermission(owner, "anything")).toBe(true);
		expect(hasActorPermission(viewer, "blog:write")).toBe(true);
		expect(hasActorPermission(viewer, "site:write")).toBe(false);
		expect(
			hasActorPermission({ ...viewer, permissions: ["*"] }, "site:write"),
		).toBe(true);
	});

	test("returns display name and required user id", () => {
		expect(actorDisplayName(owner)).toBe("luhanxin");
		expect(actorDisplayName({ ...owner, login: undefined })).toBe("luhanxin");
		expect(actorDisplayName(ANONYMOUS_ACTOR)).toBeNull();
		expect(requireActorUserId(owner)).toBe("user-1");
		expect(() => requireActorUserId({ ...owner, userId: undefined })).toThrow(
			ActorForbiddenError,
		);
	});
});

describe("actor assertions", () => {
	test("reject anonymous and non-owner actors", () => {
		expect(() => assertSignedInActor(ANONYMOUS_ACTOR)).toThrow(
			ActorForbiddenError,
		);
		expect(() => assertOwnerActor(viewer)).toThrow(ActorForbiddenError);
		expect(() => assertOwnerActor(promotedOwner)).not.toThrow();
	});

	test("primary owner assertion excludes promoted owners", () => {
		expect(() => assertPrimaryOwnerActor(owner)).not.toThrow();
		expect(() => assertPrimaryOwnerActor(promotedOwner)).toThrow(
			"仅站点主所有者可执行此操作",
		);
	});

	test("permission assertion checks custom permission", () => {
		expect(() => assertActorPermission(viewer, "blog:write")).not.toThrow();
		expect(() => assertActorPermission(viewer, "site:write")).toThrow(
			"缺少权限：site:write",
		);
	});
});
