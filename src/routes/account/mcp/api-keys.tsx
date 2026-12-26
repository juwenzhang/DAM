import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { Button } from "#/components/ui/button";
import { pageHead } from "#/lib/seo";
import { ApiKeysPanel } from "#/modules/auth/web/api-keys-panel";

export const Route = createFileRoute("/account/mcp/api-keys")({
	head: () =>
		pageHead({
			title: "API 密钥 | DAM",
			description: "管理用于访问 DAM /api/v1 的 API Key",
			path: "/account/mcp/api-keys",
			noIndex: true,
		}),
	component: ApiKeysRoute,
});

function ApiKeysRoute() {
	return (
		<div className="space-y-4">
			<div className="flex justify-end">
				<Button asChild variant="outline" size="sm">
					<Link to="/api-docs" preload="intent">
						<BookOpen size={15} aria-hidden="true" />
						API 文档
					</Link>
				</Button>
			</div>
			<ApiKeysPanel />
		</div>
	);
}
