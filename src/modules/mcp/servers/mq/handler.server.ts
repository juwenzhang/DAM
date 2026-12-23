import type { RemoteMcpConnection } from "#/modules/mcp/contracts/remote";
import { createRemoteMcpHandlers } from "#/server/mcp/remote-route.server";
import { MQ_TOOLS } from "./tools";

export const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
	rateMax: 20,
	serverName: "dam-mq",
	toolsByEngine: MQ_TOOLS,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端 MQ 客户端进入客户端包
		const { runMqTool } = await import("#/modules/mcp/servers/mq/remote");
		return runMqTool(connection, tool, args);
	},
});
