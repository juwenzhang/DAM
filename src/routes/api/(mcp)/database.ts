import { createFileRoute } from "@tanstack/react-router";
import type { RemoteDbConnection } from "#/features/projects/database-mcp/remote";
import { createRemoteMcpHandlers } from "#/features/projects/shared/remote-mcp-route";

const handlers = createRemoteMcpHandlers<RemoteDbConnection>({
	rateMax: 20,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端数据库驱动进入客户端包
		const { runDatabaseTool } = await import(
			"#/features/projects/database-mcp/remote"
		);
		return runDatabaseTool(connection, tool, args);
	},
});

export const Route = createFileRoute("/api/(mcp)/database")({
	server: {
		handlers,
	},
});
