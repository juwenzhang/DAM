import type { ResumeWorkspace } from "@dam/domain/resume/resume";
import { createServerFn } from "@tanstack/react-start";
import { parseResumeWorkspace } from "../model/parse";

async function requireResumeLogin(): Promise<string> {
	const { getViewer, ForbiddenError } = await import(
		"#/modules/auth/application/auth.service.server"
	);
	const viewer = await getViewer();
	if (!viewer.signedIn || !viewer.login) {
		throw new ForbiddenError("请先登录");
	}
	return viewer.login;
}

export const getResumeSessionFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<{ signedIn: boolean }> => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		return { signedIn: Boolean(viewer.signedIn && viewer.login) };
	},
);

export const getResumeDraftFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<{
		signedIn: boolean;
		storageReady: boolean;
		workspace: ResumeWorkspace | null;
	}> => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		const { isResumeDraftStorageReady, getResumeDraft, resumeDraftOwnerKey } =
			await import("#/modules/resume/application/draft.service.server");
		const storageReady = isResumeDraftStorageReady();
		if (!viewer.signedIn || !viewer.login) {
			return { signedIn: false, storageReady, workspace: null };
		}
		const workspace = await getResumeDraft(resumeDraftOwnerKey(viewer.login));
		return { signedIn: true, storageReady, workspace };
	},
);

export const saveResumeDraftFn = createServerFn({ method: "POST" })
	.validator((data: unknown): ResumeWorkspace => {
		const parsed = parseResumeWorkspace(data);
		if (!parsed) throw new Error("简历草稿数据格式无效");
		return parsed;
	})
	.handler(async (ctx): Promise<{ saved: boolean }> => {
		const login = await requireResumeLogin();
		const { saveResumeDraft, resumeDraftOwnerKey } = await import(
			"#/modules/resume/application/draft.service.server"
		);
		return {
			saved: await saveResumeDraft(resumeDraftOwnerKey(login), ctx.data),
		};
	});

export const deleteResumeDraftFn = createServerFn({
	method: "POST",
}).handler(async (): Promise<{ deleted: boolean }> => {
	const login = await requireResumeLogin();
	const { deleteResumeDraft, resumeDraftOwnerKey } = await import(
		"#/modules/resume/application/draft.service.server"
	);
	return {
		deleted: await deleteResumeDraft(resumeDraftOwnerKey(login)),
	};
});
