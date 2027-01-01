import type { ResumeWorkspace } from "@dam/domain/resume/resume";
import {
	getPrisma,
	isDatabaseConfigured,
} from "@dam/server-kit/db/prisma.server";
import type { Prisma } from "@dam/server-kit/generated/prisma/client";
import { parseResumeWorkspace } from "../model/parse";

/** 草稿按登录用户隔离；网页与 MCP 使用同一 ownerKey 才能互通 */
export function resumeDraftOwnerKey(login: string): string {
	return `user:${login.trim().toLowerCase()}`;
}

export function isResumeDraftStorageReady(): boolean {
	return isDatabaseConfigured();
}

export async function getResumeDraft(
	ownerKey: string,
): Promise<ResumeWorkspace | null> {
	if (!ownerKey || !isDatabaseConfigured()) return null;
	try {
		const row = await getPrisma().resumeDraft.findUnique({
			where: { ownerKey },
		});
		if (!row) return null;
		return parseResumeWorkspace(row.workspace);
	} catch (error) {
		console.warn(
			"[resume] 读取服务端草稿失败，降级到本地工作区：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

export async function saveResumeDraft(
	ownerKey: string,
	workspace: ResumeWorkspace,
): Promise<boolean> {
	const parsed = parseResumeWorkspace(workspace);
	if (!ownerKey || !parsed || !isDatabaseConfigured()) return false;
	const json = parsed as unknown as Prisma.InputJsonValue;
	try {
		await getPrisma().resumeDraft.upsert({
			where: { ownerKey },
			create: { ownerKey, workspace: json },
			update: { workspace: json },
		});
		return true;
	} catch (error) {
		console.warn(
			"[resume] 保存服务端草稿失败，仍保留本地数据：",
			error instanceof Error ? error.message : error,
		);
		return false;
	}
}

export async function deleteResumeDraft(ownerKey: string): Promise<boolean> {
	if (!ownerKey || !isDatabaseConfigured()) return false;
	try {
		await getPrisma().resumeDraft.deleteMany({ where: { ownerKey } });
		return true;
	} catch (error) {
		console.warn(
			"[resume] 删除服务端草稿失败：",
			error instanceof Error ? error.message : error,
		);
		return false;
	}
}
