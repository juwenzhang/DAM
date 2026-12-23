import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/database/handler.server";

export const Route = createFileRoute("/api/(mcp)/database")({
	server: {
		handlers,
	},
});
