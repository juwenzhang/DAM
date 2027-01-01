import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/resume/handler.server";

export const Route = createFileRoute("/api/(mcp)/resume")({
	server: {
		handlers,
	},
});
