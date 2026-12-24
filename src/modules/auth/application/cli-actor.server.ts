import type { Actor } from "#/modules/auth/contracts/actor";

/**
 * 本地维护脚本使用的站长 Actor（例如 pnpm blog:publish / 数据回填）。
 * 不代表 HTTP 入口身份；仅在服务端脚本中显式构造。
 */
export function createCliOwnerActor(login = "cli"): Actor {
	return {
		kind: "api-key",
		login,
		name: login,
		isOwner: true,
		isPrimaryOwner: true,
		permissions: [],
	};
}
