import { createFileRoute, redirect } from "@tanstack/react-router";

/** API Key 管理已并入 MCP 与 API 中心，保留旧链接重定向 */
export const Route = createFileRoute("/account/api-keys")({
	beforeLoad: () => {
		throw redirect({ to: "/account/mcp/api-keys", replace: true });
	},
});
