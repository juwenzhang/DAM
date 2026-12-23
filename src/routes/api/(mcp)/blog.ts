import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/blog/handler.server";

export const Route = createFileRoute("/api/(mcp)/blog")({
	server: {
		handlers,
	},
});
