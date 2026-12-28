import { createFileRoute } from "@tanstack/react-router";
import { WEB_MANIFEST } from "#/components/pwa/web-manifest";

export const Route = createFileRoute("/manifest.webmanifest")({
	server: {
		handlers: {
			GET: () =>
				new Response(JSON.stringify(WEB_MANIFEST, null, "\t"), {
					status: 200,
					headers: {
						"Content-Type": "application/manifest+json; charset=utf-8",
						"Cache-Control": "public, max-age=3600, s-maxage=86400",
					},
				}),
		},
	},
});
