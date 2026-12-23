import { Loader2, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import type {
	SiteUserAdminView,
	SiteUserRole,
} from "#/modules/users/contracts/user";
import { updateSiteUserRoleFn } from "./functions";

const selectClass =
	"rounded-lg border border-(--line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--ink) outline-none transition-colors focus:border-(--sakura)";

function formatDate(iso: string): string {
	return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function AdminUsersPanel({ initial }: { initial: SiteUserAdminView[] }) {
	const { data: viewer } = useViewer();
	const [users, setUsers] = useState(initial);
	const [workingId, setWorkingId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const handleRoleChange = async (id: string, role: SiteUserRole) => {
		setWorkingId(id);
		setError(null);
		setNotice(null);
		try {
			const updated = await updateSiteUserRoleFn({ data: { id, role } });
			setUsers((prev) =>
				prev.map((user) => (user.id === updated.id ? updated : user)),
			);
			setNotice(
				`已更新 ${updated.name} 的角色为「${updated.role === "owner" ? "站长" : "普通用户"}」`,
			);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "更新角色失败");
		} finally {
			setWorkingId(null);
		}
	};

	return (
		<div className="space-y-5">
			{error && (
				<div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
					{error}
				</div>
			)}
			{notice && (
				<div className="rounded-xl border border-(--line-strong) bg-(--chip-bg) px-4 py-3 text-sm text-(--sakura)">
					{notice}
				</div>
			)}

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 className="display-title flex items-center gap-2 text-lg font-bold text-(--ink)">
							<UserRound
								size={17}
								aria-hidden="true"
								className="text-(--sakura)"
							/>
							站点用户
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							管理登录过本站的 GitHub 用户与站点角色。MCP 细粒度工具权限仍在
							/account/mcp/tokens 的「用户权限管理」中维护；站长角色变更会同步到
							MCP 档案。
						</p>
					</div>
					<span className="font-mono text-xs text-(--ink-soft)">
						{users.length} 个用户
					</span>
				</div>
			</Card>

			{users.length === 0 ? (
				<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
					暂无站点用户。
				</Card>
			) : (
				<div className="space-y-3">
					{users.map((user) => {
						const isSelf = viewer?.userId === user.githubId;
						const isOwner = user.role === "owner";
						return (
							<Card
								key={user.id}
								className="island-shell hud-corners rounded-2xl p-4 md:p-5"
							>
								<div className="flex flex-col gap-4 md:flex-row md:items-center">
									{user.avatarUrl ? (
										<img
											src={user.avatarUrl}
											alt=""
											width={44}
											height={44}
											referrerPolicy="no-referrer"
											className="h-11 w-11 rounded-xl border border-(--chip-line) object-cover"
										/>
									) : (
										<div className="flex h-11 w-11 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
											<UserRound size={18} aria-hidden="true" />
										</div>
									)}
									<div className="min-w-0 flex-1">
										<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--ink)">
											{user.name}
											<span className="font-mono text-xs font-normal text-(--ink-soft)">
												@{user.githubLogin}
											</span>
											{isSelf && (
												<Badge
													variant="outline"
													className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.6rem] text-(--ink-soft)"
												>
													当前账号
												</Badge>
											)}
											<Badge
												variant="outline"
												className={cn(
													"font-mono text-[0.6rem]",
													isOwner
														? "border-(--sakura)/40 bg-(--sakura)/10 text-(--sakura)"
														: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)",
												)}
											>
												{isOwner ? "站长" : "普通用户"}
											</Badge>
										</p>
										<p className="mt-1 text-[0.7rem] leading-5 text-(--ink-soft)">
											{user.email || "—"}
										</p>
										<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.64rem] text-(--ink-soft)">
											<span>文章 {user.authoredPostCount}</span>
											<span>协作 {user.collaboratorPostCount}</span>
											<span>加入 {formatDate(user.createdAt)}</span>
											<span>
												MCP：
												{user.mcpProfile
													? `${user.mcpProfile.role === "owner" ? "站长" : "标准"} · ${user.mcpProfile.active ? "启用" : "停用"}`
													: "未建档"}
											</span>
										</div>
									</div>
									<div className="flex items-center gap-2 md:justify-end">
										{isSelf ? (
											<span className="inline-flex items-center gap-1.5 text-[0.68rem] text-(--ink-soft)">
												<ShieldCheck size={13} aria-hidden="true" />
												不可修改自己的角色
											</span>
										) : (
											<>
												{workingId === user.id && (
													<Loader2
														size={14}
														className="animate-spin text-(--ink-soft)"
														aria-hidden="true"
													/>
												)}
												<select
													value={user.role}
													disabled={workingId === user.id}
													onChange={(event) =>
														void handleRoleChange(
															user.id,
															event.target.value as SiteUserRole,
														)
													}
													className={selectClass}
													aria-label={`修改 ${user.name} 的角色`}
												>
													<option value="user">普通用户</option>
													<option value="owner">站长</option>
												</select>
											</>
										)}
									</div>
								</div>
							</Card>
						);
					})}
				</div>
			)}
		</div>
	);
}
