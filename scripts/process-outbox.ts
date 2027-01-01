// 手动执行 outbox 批次处理：适合本地调试 / 定时任务补偿。
import path from "node:path";

process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));

const { processNotificationEmailOutbox } = await import(
	"@dam/notifications/outbox.server"
);

let picked = 0;
let published = 0;
let failed = 0;
let recovered = 0;
let reconciled = 0;
for (let round = 0; round < 10; round += 1) {
	const result = await processNotificationEmailOutbox({ limit: 20 });
	picked += result.picked;
	published += result.published;
	failed += result.failed;
	recovered += result.recovered;
	reconciled += result.reconciled;
	console.log(
		`[outbox] round=${round + 1} picked=${result.picked} published=${result.published} failed=${result.failed} skipped=${result.skipped} recovered=${result.recovered} reconciled=${result.reconciled}`,
	);
	if (result.picked === 0 && result.recovered === 0) break;
}
console.log(
	`[outbox] done picked=${picked} published=${published} failed=${failed} recovered=${recovered} reconciled=${reconciled}`,
);

const { getPrisma } = await import("@dam/server-kit/db/prisma.server");
await getPrisma()
	.$disconnect()
	.catch(() => {});
