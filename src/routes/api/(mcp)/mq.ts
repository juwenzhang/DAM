import { createFileRoute } from "@tanstack/react-router";
import { MQ_TOOLS } from "#/features/projects/mq-mcp/tools";
import { createRemoteMcpHandlers } from "#/features/projects/shared/remote-mcp-route";
import type { RemoteMcpConnection } from "#/features/projects/shared/remote-types";

const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
	rateMax: 20,
	serverName: "dam-mq",
	toolsByEngine: MQ_TOOLS,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端 MQ 客户端进入客户端包
		const { runMqTool } = await import("#/features/projects/mq-mcp/remote");
		return runMqTool(connection, tool, args);
	},
});

export const Route = createFileRoute("/api/(mcp)/mq")({
	server: {
		handlers,
	},
});
