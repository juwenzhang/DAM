import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/annual/handler.server";

export const Route = createFileRoute("/api/(mcp)/annual")({
	server: {
		handlers,
	},
});
