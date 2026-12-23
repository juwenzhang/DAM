import type { RemoteMcpConnection } from "#/modules/mcp/contracts/remote";
import { createRemoteMcpHandlers } from "#/server/mcp/remote-route.server";
import { REGISTER_CONFIG_TOOLS } from "./tools";

export const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
	rateMax: 20,
	serverName: "dam-register-config",
	toolsByEngine: REGISTER_CONFIG_TOOLS,
	run: async (connection, tool, args) => {
		// 动态导入，避免服务端请求逻辑进入客户端包
		const { runRegisterConfigTool } = await import(
			"#/modules/mcp/servers/register-config/remote"
		);
		return runRegisterConfigTool(connection, tool, args);
	},
});
