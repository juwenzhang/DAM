// 下一阶段迭代的历史数据幂等回填：
// 1) mcp_users -> users 关联；2) 历史文章作者/协作者回填站长；3) searchText 回填；
// 4) MongoDB 历史读模型补齐 visibility=public。可重复执行。
import path from "node:path";

process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));

const { getPrisma } = await import("../src/server/db/prisma.server");
const { getPrimaryOwnerUser } = await import(
	"../src/modules/users/infrastructure/users.server"
);
const { ensureMcpUserForUser } = await import(
	"../src/modules/mcp/infrastructure/tokens.server"
);
const { getEditablePost, buildSearchText } = await import(
	"../src/modules/blog/application/publish.service.server"
);
const { getMongoCollection } = await import(
	"../src/server/db/mongo.server"
);

const prisma = getPrisma();
const owner = await getPrimaryOwnerUser();
console.log(`owner user: ${owner.githubLogin} (${owner.id})`);

// 1) 回填 mcp_users 的 user_id 指向 users
const mcpUsers = await prisma.mcpUser.findMany();
let linked = 0;
for (const mcpUser of mcpUsers) {
	if (mcpUser.userId) continue;
	const role = mcpUser.role === "OWNER" ? "OWNER" : "USER";
	let user = await prisma.user.findUnique({
		where: { githubId: mcpUser.githubId },
	});
	if (!user) {
		user = await prisma.user.findUnique({
			where: { githubLogin: mcpUser.githubLogin },
		});
	}
	if (user) {
		user = await prisma.user.update({
			where: { id: user.id },
			data: {
				githubId: mcpUser.githubId,
				githubLogin: mcpUser.githubLogin,
				name: mcpUser.name,
				email: mcpUser.email,
				role,
			},
		});
	} else {
		user = await prisma.user.create({
			data: {
				githubId: mcpUser.githubId,
				githubLogin: mcpUser.githubLogin,
				name: mcpUser.name,
				email: mcpUser.email,
				role,
			},
		});
	}
	await prisma.mcpUser.update({
		where: { id: mcpUser.id },
		data: { userId: user.id },
	});
	linked += 1;
}
console.log(`linked mcp_users: ${linked}`);

// 2) 历史文章：作者/协作者回填站长 + 搜索文本回填
const posts = await prisma.post.findMany({
	select: {
		id: true,
		slug: true,
		authorUserId: true,
		searchText: true,
		status: true,
	},
});
let authors = 0;
let searchBackfilled = 0;
for (const post of posts) {
	if (!post.authorUserId) {
		await prisma.post.update({
			where: { id: post.id },
			data: { authorUserId: owner.id },
		});
		authors += 1;
	}
	await prisma.postCollaborator.upsert({
		where: { postId_userId: { postId: post.id, userId: owner.id } },
		create: {
			postId: post.id,
			userId: owner.id,
			role: "AUTHOR",
			sortOrder: 0,
		},
		update: {},
	});
	if (
		!post.searchText &&
		(post.status === "PUBLISHED" || post.status === "PENDING_REVIEW")
	) {
		const editable = await getEditablePost(post.slug);
		if (editable) {
			await prisma.post.update({
				where: { id: post.id },
				data: {
					searchText: buildSearchText({
						title: editable.title,
						titleEn: editable.titleEn,
						description: editable.description,
						descriptionEn: editable.descriptionEn,
						tags: editable.tags,
						content: editable.content,
					}),
				},
			});
			searchBackfilled += 1;
		}
	}
}
console.log(
	`posts total=${posts.length} authorBackfilled=${authors} collaborators=${posts.length} searchTextBackfilled=${searchBackfilled}`,
);

// 3) MongoDB 历史文档补齐 visibility
try {
	const collection = await getMongoCollection<{ _id: string; visibility?: string }>(
		"post_documents",
	);
	if (collection) {
		const result = await collection.updateMany(
			{ visibility: { $exists: false } },
			{ $set: { visibility: "public" } },
		);
		console.log(`mongo visibility backfilled: ${result.modifiedCount}`);
	}
} catch (error) {
	console.warn(
		"[backfill] mongo update failed:",
		error instanceof Error ? error.message : error,
	);
}

// 4) 示例：确保已关联用户可建立 MCP 档案（无 mcp 档案的已有用户）
let profiles = 0;
for (const user of await prisma.user.findMany()) {
	await ensureMcpUserForUser(user).catch(() => null);
	profiles += 1;
}
console.log(`ensured mcp profiles: ${profiles}`);

await prisma.$disconnect();
process.exit(0);
