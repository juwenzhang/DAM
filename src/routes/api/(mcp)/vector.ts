import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/vector/handler.server";

export const Route = createFileRoute("/api/(mcp)/vector")({
	server: {
		handlers,
	},
});
