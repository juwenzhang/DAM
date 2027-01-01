// Outbox 常驻 worker：轮询 PostgreSQL 投递通知邮件，失败按现有退避策略重试。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { processNotificationEmailOutbox } from "@dam/notifications/outbox.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";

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

const pollIntervalMs = Math.max(
	Number(process.env.OUTBOX_POLL_INTERVAL_MS ?? 2000) || 2000,
	250,
);
const batchLimit = Math.min(
	Math.max(Number(process.env.OUTBOX_BATCH_LIMIT ?? 20) || 20, 1),
	100,
);
const maintenanceIntervalMs = Math.max(
	Number(process.env.OUTBOX_MAINTENANCE_INTERVAL_MS ?? 60_000) || 60_000,
	1000,
);

let stopping = false;
let timer: NodeJS.Timeout | null = null;
let inFlight: Promise<void> | null = null;
let lastMaintenanceAt = 0;

async function runOnce(): Promise<void> {
	try {
		const now = Date.now();
		const maintenance = now - lastMaintenanceAt >= maintenanceIntervalMs;
		if (maintenance) lastMaintenanceAt = now;
		const result = await processNotificationEmailOutbox({
			limit: batchLimit,
			maintenance,
		});
		if (result.picked > 0 || result.recovered > 0 || result.reconciled > 0) {
			console.log(
				`[worker:outbox] picked=${result.picked} published=${result.published} failed=${result.failed} skipped=${result.skipped} recovered=${result.recovered} reconciled=${result.reconciled}`,
			);
		}
	} catch (error) {
		console.error(
			"[worker:outbox] 轮询失败：",
			error instanceof Error ? error.message : error,
		);
	}
}

function scheduleNext(): void {
	if (stopping) return;
	timer = setTimeout(() => {
		inFlight = runOnce().finally(() => {
			inFlight = null;
			scheduleNext();
		});
	}, pollIntervalMs);
}

async function shutdown(signal: string): Promise<void> {
	if (stopping) return;
	stopping = true;
	if (timer) clearTimeout(timer);
	console.log(`[worker:outbox] 收到 ${signal}，等待当前批次结束`);
	await inFlight;
	await getPrisma()
		.$disconnect()
		.catch(() => {});
	process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

console.log(
	`[worker:outbox] started pollIntervalMs=${pollIntervalMs} batchLimit=${batchLimit} maintenanceIntervalMs=${maintenanceIntervalMs}`,
);
inFlight = runOnce().finally(() => {
	inFlight = null;
	scheduleNext();
});
