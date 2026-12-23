import { createFileRoute } from "@tanstack/react-router";
import { handlers } from "#/modules/mcp/servers/mq/handler.server";

export const Route = createFileRoute("/api/(mcp)/mq")({
	server: {
		handlers,
	},
});
