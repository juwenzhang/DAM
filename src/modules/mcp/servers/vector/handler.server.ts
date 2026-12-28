import type { RemoteMcpConnection } from "@dam/contracts/mcp/remote";
import { createRemoteMcpHandlers } from "@dam/server-kit/mcp/remote-route.server";
import { VECTOR_TOOLS } from "./tools";

export const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
	rateMax: 20,
	serverName: "dam-vector",
	toolsByEngine: VECTOR_TOOLS,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端请求逻辑进入客户端包
		const { runVectorTool } = await import(
			"#/modules/mcp/servers/vector/remote"
		);
		return runVectorTool(connection, tool, args);
	},
});
