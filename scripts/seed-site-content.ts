// 幂等初始化站点文案（SiteProfile / Project）：表为空时写入静态 seed，不覆盖已有数据。
import path from "node:path";

try {
	process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));
} catch {
	// 容器或 CI 仅通过环境变量注入配置
}

const { seedSiteContentFromDefaults } = await import(
	"../src/modules/site/application/site-content.service.server"
);
const { getPrisma } = await import("@dam/server-kit/db/prisma.server");

const result = await seedSiteContentFromDefaults();
console.log(
	`site content seeded: profileCreated=${result.profileCreated} projectsCreated=${result.projectsCreated} experiencesCreated=${result.experiencesCreated}`,
);
await getPrisma().$disconnect();
process.exit(0);
