/**
 * 单元 / 集成测试运行前清理真实外部依赖的环境变量，
 * 避免本机 .env.local 导致测试误连数据库、Redis 或第三方服务。
 */
const EXTERNAL_ENV_KEYS = [
	"POSTGRES_PRISMA_URL",
	"POSTGRES_URL",
	"POSTGRES_URL_NON_POOLING",
	"REDIS_URL",
	"MONGODB_URI",
	"IMAGEKIT_PRIVATE_KEY",
	"GITHUB_TOKEN",
	"GITHUB_ORG_TOKEN",
	"RESEND_API_KEY",
	"AUTH_SESSION_SECRET",
	"COLLAB_WS_URL",
	"COLLAB_TOKEN_SECRET",
] as const;

for (const key of EXTERNAL_ENV_KEYS) {
	process.env[key] = "";
}
