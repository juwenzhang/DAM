import path from "node:path";
import { defineConfig } from "prisma/config";
import { normalizePostgresUrl } from "./packages/server-kit/src/db/postgres-url";

/**
 * Prisma 7 配置：
 * - schema 保留在 prisma/schema.prisma
 * - 连接串从 schema 迁移到这里（Prisma 7 的 datasource 只保留 provider）
 * - 这里给 Prisma CLI / Migrate 使用直连（non-pooling）URL；运行时 PrismaClient
 *   的池化连接串由 src/server/db/prisma.server.ts 通过 @prisma/adapter-pg 提供
 * - 不使用 `env()` 助手：它在变量缺失时会直接抛错，导致 Vercel/CI 安装阶段
 *   `prisma generate` 失败；用 process.env + 空串兜底，generate 不需要真实连接
 */
const migrateDatabaseUrl =
	normalizePostgresUrl(process.env.POSTGRES_URL_NON_POOLING) ||
	normalizePostgresUrl(process.env.POSTGRES_PRISMA_URL) ||
	normalizePostgresUrl(process.env.POSTGRES_URL);

export default defineConfig({
	schema: path.join("prisma", "schema.prisma"),
	migrations: {
		path: path.join("prisma", "migrations"),
	},
	datasource: {
		url: migrateDatabaseUrl,
	},
});
