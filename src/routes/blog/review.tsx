import { createFileRoute, redirect } from "@tanstack/react-router";

// 审核功能已合并进文章管理页，保留旧路径兼容跳转
export const Route = createFileRoute("/blog/review")({
	beforeLoad: () => {
		throw redirect({
			to: "/blog/manage",
			search: { status: "pending_review" },
		});
	},
});
