import { createFileRoute } from "@tanstack/react-router";
import { createRemoteMcpHandlers } from "#/features/projects/shared/remote-mcp-route";
import type { RemoteMcpConnection } from "#/features/projects/shared/remote-types";

const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
	rateMax: 20,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端请求逻辑进入客户端包
		const { runRegisterConfigTool } = await import(
			"#/features/projects/register-config-mcp/remote"
		);
		return runRegisterConfigTool(connection, tool, args);
	},
});

export const Route = createFileRoute("/api/(mcp)/register-config")({
	server: {
		handlers,
	},
});
