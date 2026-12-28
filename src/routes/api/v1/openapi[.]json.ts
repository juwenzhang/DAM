import { getOpenApiDocument } from "@dam/server-kit/http/openapi.server";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/openapi.json")({
	server: {
		handlers: {
			GET: async () =>
				new Response(JSON.stringify(getOpenApiDocument()), {
					status: 200,
					headers: {
						"Content-Type": "application/json; charset=utf-8",
						"Cache-Control": "public, max-age=300",
						"X-API-Version": "v1",
					},
				}),
		},
	},
});
