import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/announcements/handler.server";

export const Route = createFileRoute("/api/(mcp)/announcements")({
	server: {
		handlers,
	},
});
