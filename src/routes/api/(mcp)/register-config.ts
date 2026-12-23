import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/register-config/handler.server";

export const Route = createFileRoute("/api/(mcp)/register-config")({
	server: {
		handlers,
	},
});
