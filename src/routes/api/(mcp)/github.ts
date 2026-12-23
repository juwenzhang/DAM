import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/github/handler.server";

export const Route = createFileRoute("/api/(mcp)/github")({
	server: {
		handlers,
	},
});
