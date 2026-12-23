import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { Button } from "#/components/ui/button";
import { pageHead } from "#/lib/seo";
import { ApiKeysPanel } from "#/modules/auth/web/api-keys-panel";

export const Route = createFileRoute("/account/api-keys")({
	head: () =>
		pageHead({
			title: "API 密钥 | DAM",
			description: "管理用于访问 DAM /api/v1 的 API Key",
			path: "/account/api-keys",
			noIndex: true,
		}),
	component: ApiKeysRoute,
});

function ApiKeysRoute() {
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="DAM · API ACCESS"
				title="API 密钥"
				sub="为脚本、CI 或其他客户端创建限时 API Key，访问 /api/v1 接口；明文只在创建时显示一次。"
				action={
					<Button asChild variant="outline">
						<Link to="/api-docs" preload="intent">
							<BookOpen size={16} aria-hidden="true" />
							API 文档
						</Link>
					</Button>
				}
			/>
			<div className="mt-8">
				<AuthGate>
					<ApiKeysPanel />
				</AuthGate>
			</div>
		</div>
	);
}
