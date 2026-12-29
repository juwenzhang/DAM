// 重建平台知识库索引（只收录已发布公开内容），可重复执行且内容未变化时自动跳过。
import path from "node:path";

try {
	process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));
} catch {
	// 容器或 CI 仅通过环境变量注入配置
}

const { reindexPlatformKnowledge } = await import(
	"@dam/knowledge/platform-index.server"
);
const { getPrisma } = await import("@dam/server-kit/db/prisma.server");

const startedAt = Date.now();
const result = await reindexPlatformKnowledge();
console.log(
	`knowledge reindexed: documents=${result.documents} chunks=${result.chunks} skipped=${result.skipped} elapsedMs=${Date.now() - startedAt}`,
);
await getPrisma().$disconnect();
process.exit(0);
