// Hocuspocus 协作服务：校验短时令牌，并把 Yjs 文档快照持久化到 PostgreSQL。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@hocuspocus/server";
import * as Y from "yjs";
import {
	authorizeCollabDocument,
	loadCollabState,
	saveCollabState,
} from "#/modules/collab/application/collab-document.service.server";
import { parseCollabDocumentName } from "#/modules/collab/contracts/collab";
import { getPrisma } from "#/server/db/prisma.server";

function loadLocalEnv(): void {
	if (process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV) return;
	try {
		const repoRoot = path.resolve(
			path.dirname(fileURLToPath(import.meta.url)),
			"../../..",
		);
		process.loadEnvFile?.(path.join(repoRoot, ".env.local"));
	} catch {
		// 本地没有 .env.local 时由运行环境变量提供配置
	}
}

loadLocalEnv();

interface CollabContext {
	userId: string;
	login: string;
	slug: string;
	isOwner: boolean;
}

const port = Number(process.env.PORT ?? 1234) || 1234;
const host = process.env.HOST ?? "0.0.0.0";

const server = new Server<CollabContext>({
	port,
	address: host,
	stopOnSignals: false,
	debounce: Number(process.env.COLLAB_STORE_DEBOUNCE_MS ?? 2000) || 2000,
	maxDebounce:
		Number(process.env.COLLAB_STORE_MAX_DEBOUNCE_MS ?? 10000) || 10000,

	async onAuthenticate({ token, documentName }) {
		const payload = await authorizeCollabDocument(token, documentName);
		return {
			userId: payload.userId,
			login: payload.login,
			slug: payload.slug,
			isOwner: payload.isOwner,
		} satisfies CollabContext;
	},

	async onLoadDocument({ documentName, document }) {
		const slug = parseCollabDocumentName(documentName);
		if (!slug) throw new Error("invalid document name");
		const state = await loadCollabState(slug);
		if (state) Y.applyUpdate(document, state);
		return document;
	},

	async onStoreDocument({ documentName, document, lastContext }) {
		const slug = parseCollabDocumentName(documentName);
		if (!slug) return;
		const state = Y.encodeStateAsUpdate(document);
		await saveCollabState(slug, state, lastContext?.userId ?? null);
	},
});

async function shutdown(signal: string): Promise<void> {
	console.log(`[collab] 收到 ${signal}，正在停止协作服务`);
	await server.destroy().catch(() => {});
	await getPrisma()
		.$disconnect()
		.catch(() => {});
	process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await server.listen(port);
console.log(`[collab] Hocuspocus listening on ${host}:${port}`);
