import { createFileRoute, redirect } from "@tanstack/react-router";

// 审核功能已合并进站点管理页，保留旧路径兼容跳转
export const Route = createFileRoute("/blog/review")({
	beforeLoad: () => {
		throw redirect({
			to: "/settings/manage",
			search: { status: "pending_review" },
		});
	},
});
