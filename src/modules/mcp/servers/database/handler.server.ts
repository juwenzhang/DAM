import { createRemoteMcpHandlers } from "@dam/server-kit/mcp/remote-route.server";
import type { RemoteDbConnection } from "./remote";
import { DB_TOOLS } from "./tools";

export const handlers = createRemoteMcpHandlers<RemoteDbConnection>({
	rateMax: 20,
	serverName: "dam-database",
	toolsByEngine: DB_TOOLS,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端数据库驱动进入客户端包
		const { runDatabaseTool } = await import(
			"#/modules/mcp/servers/database/remote"
		);
		return runDatabaseTool(connection, tool, args);
	},
});
