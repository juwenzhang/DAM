import type { ResumeWorkspace } from "@dam/domain/resume/resume";
import { createServerFn } from "@tanstack/react-start";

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
		if (!viewer.signedIn) {
			return { signedIn: false, storageReady, workspace: null };
		}
		const workspace = viewer.login
			? await getResumeDraft(resumeDraftOwnerKey(viewer.login))
			: null;
		return { signedIn: true, storageReady, workspace };
	},
);

export const saveResumeDraftFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data as ResumeWorkspace)
	.handler(async (ctx): Promise<{ saved: boolean }> => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		if (!viewer.signedIn || !viewer.login) return { saved: false };
		const { saveResumeDraft, resumeDraftOwnerKey } = await import(
			"#/modules/resume/application/draft.service.server"
		);
		return {
			saved: await saveResumeDraft(resumeDraftOwnerKey(viewer.login), ctx.data),
		};
	});

export const deleteResumeDraftFn = createServerFn({
	method: "POST",
}).handler(async (): Promise<{ deleted: boolean }> => {
	const { getViewer } = await import(
		"#/modules/auth/application/auth.service.server"
	);
	const viewer = await getViewer();
	if (!viewer.signedIn || !viewer.login) return { deleted: false };
	const { deleteResumeDraft, resumeDraftOwnerKey } = await import(
		"#/modules/resume/application/draft.service.server"
	);
	return {
		deleted: await deleteResumeDraft(resumeDraftOwnerKey(viewer.login)),
	};
});
