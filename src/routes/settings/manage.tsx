import type { AnnouncementView } from "@dam/contracts/notifications/announcement";
import type { SiteUserAdminView } from "@dam/contracts/users/user";
import type { ExperienceAdminView } from "@dam/domain/experience/experience";
import type { SiteProfileData } from "@dam/domain/site/profile";
import {
	createFileRoute,
	Link,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import {
	Briefcase,
	Check,
	Eye,
	FileText,
	FolderGit2,
	Loader2,
	type LucideIcon,
	Megaphone,
	Pencil,
	Plus,
	RefreshCw,
	Search,
	Share2,
	Trash2,
	UserRound,
	UsersRound,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { OwnerOnlyNotice } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { cn } from "#/lib/utils";
import { getViewerFn } from "#/modules/auth/web/functions";
import type { ShareTokenAdminView } from "#/modules/blog/application/share.service.server";
import { AdminCollaboratorDialog } from "#/modules/blog/web/admin-collaborator-dialog";
import {
	deletePostFn,
	listAdminPostsFn,
} from "#/modules/blog/web/functions/admin.functions";
import { reviewPostFn } from "#/modules/blog/web/functions/review.functions";
import {
	deleteShareTokenFn,
	listShareTokensFn,
	renewShareTokenFn,
	revokeShareTokenFn,
} from "#/modules/blog/web/functions/share.functions";
import { AdminExperiencePanel } from "#/modules/experience/web/admin-experience-panel";
import { listExperiencesAdminFn } from "#/modules/experience/web/functions";
import { AdminAnnouncementsPanel } from "#/modules/notifications/web/admin-announcements-panel";
import { listAnnouncementsFn } from "#/modules/notifications/web/announcement.functions";
import { AdminProjectsPanel } from "#/modules/projects/web/admin-projects-panel";
import { listProjectsAdminFn } from "#/modules/projects/web/functions";
import { AdminProfilePanel } from "#/modules/site/web/admin-profile-panel";
import { getSiteBootstrapFn } from "#/modules/site/web/functions";
import { AdminUsersPanel } from "#/modules/users/web/admin-users-panel";
import { listSiteUsersFn } from "#/modules/users/web/functions";
import { m } from "#/paraglide/messages";

type StatusFilter = "all" | "published" | "draft" | "pending_review";

type ManageTab =
	| "posts"
	| "shares"
	| "profile"
	| "projects"
	| "experience"
	| "users"
	| "announcements";

export const Route = createFileRoute("/settings/manage")({
	validateSearch: (
		search: Record<string, unknown>,
	): { status?: StatusFilter; tab?: ManageTab } => {
		const result: { status?: StatusFilter; tab?: ManageTab } = {};
		const status = search.status;
		if (
			status === "all" ||
			status === "published" ||
			status === "draft" ||
			status === "pending_review"
		) {
			result.status = status;
		}
		if (
			search.tab === "posts" ||
			search.tab === "shares" ||
			search.tab === "profile" ||
			search.tab === "projects" ||
			search.tab === "experience" ||
			search.tab === "users" ||
			search.tab === "announcements"
		) {
			result.tab = search.tab;
		}
		return result;
	},
	head: () =>
		pageHead({
			title: `${m.blog_manage_title()} | DAM`,
			description: m.blog_manage_kicker(),
			path: "/settings/manage",
			noIndex: true,
		}),
	loader: async () => {
		const [postsData, viewer] = await Promise.all([
			listAdminPostsFn(),
			getViewerFn(),
		]);
		const isPrimaryOwner = Boolean(viewer.signedIn && viewer.isPrimaryOwner);
		if (!postsData.allowed) {
			return {
				allowed: false as const,
				isPrimaryOwner: false,
				canManageAnnouncements: false,
				posts: [],
				shareTokens: [] as ShareTokenAdminView[],
				profile: null as SiteProfileData | null,
				adminProjects: [],
				adminExperiences: [] as ExperienceAdminView[],
				users: [] as SiteUserAdminView[],
				announcements: [] as AnnouncementView[],
			};
		}
		const [
			sharesData,
			siteData,
			projectsData,
			experiencesData,
			usersData,
			announcementsData,
		] = await Promise.all([
			listShareTokensFn(),
			isPrimaryOwner ? getSiteBootstrapFn() : Promise.resolve(null),
			isPrimaryOwner ? listProjectsAdminFn() : Promise.resolve(null),
			isPrimaryOwner ? listExperiencesAdminFn() : Promise.resolve(null),
			listSiteUsersFn(),
			listAnnouncementsFn(),
		]);
		return {
			allowed: true as const,
			isPrimaryOwner,
			canManageAnnouncements: announcementsData.allowed,
			posts: postsData.posts,
			shareTokens: sharesData.allowed
				? (sharesData.tokens as ShareTokenAdminView[])
				: [],
			profile: siteData?.profile ?? null,
			adminProjects: projectsData?.allowed ? projectsData.projects : [],
			adminExperiences: experiencesData?.allowed
				? experiencesData.experiences
				: [],
			users: usersData.allowed ? usersData.users : [],
			announcements: announcementsData.allowed ? announcementsData.items : [],
		};
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ManagePostsPage,
});

type AdminPost = {
	slug: string;
	title: string;
	status: "draft" | "published" | "pending_review" | "archived";
	visibility: "public" | "private";
	date: string;
	updatedAt: string;
	coverImage: string;
	viewCount: number;
	tags: string[];
	reviewNote?: string | null;
	submittedAt?: string | null;
};

function adminStatusLabel(
	status: AdminPost["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "published") return m.editor_status_published();
	if (status === "pending_review") return m.editor_status_pending_review();
	return m.editor_status_draft();
}

function shareStatusLabel(
	status: ShareTokenAdminView["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "active") return m.blog_manage_share_status_active();
	if (status === "expired") return m.blog_manage_share_status_expired();
	if (status === "exhausted") return m.blog_manage_share_status_exhausted();
	return m.blog_manage_share_status_revoked();
}

function shareStatusClass(status: ShareTokenAdminView["status"]): string {
	if (status === "active") {
		return "border-emerald-400/40 bg-emerald-500/10 text-emerald-200";
	}
	if (status === "exhausted") {
		return "border-amber-400/40 bg-amber-500/10 text-amber-200";
	}
	if (status === "expired") {
		return "border-sky-400/40 bg-sky-500/10 text-sky-200";
	}
	return "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)";
}

function formatShareDate(iso: string): string {
	return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function ManagePostsPage() {
	const m = useM();
	const router = useRouter();
	const navigate = useNavigate();
	const search = Route.useSearch();
	const loaderData = Route.useLoaderData();
	const isPrimaryOwner = loaderData.allowed ? loaderData.isPrimaryOwner : false;
	const canManageAnnouncements = loaderData.allowed
		? loaderData.canManageAnnouncements
		: false;
	const adminExperiences = loaderData.allowed
		? loaderData.adminExperiences
		: [];
	const announcements = loaderData.allowed ? loaderData.announcements : [];
	const requestedTab: ManageTab =
		search.tab === "shares"
			? "shares"
			: search.tab === "profile"
				? "profile"
				: search.tab === "projects"
					? "projects"
					: search.tab === "experience"
						? "experience"
						: search.tab === "users"
							? "users"
							: search.tab === "announcements"
								? "announcements"
								: "posts";
	const tab: ManageTab =
		!isPrimaryOwner &&
		(requestedTab === "profile" ||
			requestedTab === "projects" ||
			requestedTab === "experience")
			? "posts"
			: requestedTab === "announcements" && !canManageAnnouncements
				? "posts"
				: requestedTab;
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>(
		search.status ?? "all",
	);
	const [deleteTarget, setDeleteTarget] = useState<AdminPost | null>(null);
	const [collabTarget, setCollabTarget] = useState<AdminPost | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [rejectTarget, setRejectTarget] = useState<AdminPost | null>(null);
	const [rejectNote, setRejectNote] = useState("");
	const [reviewing, setReviewing] = useState<string | null>(null);
	const [shareTarget, setShareTarget] = useState<{
		token: ShareTokenAdminView;
		action: "revoke" | "delete";
	} | null>(null);
	const [shareWorking, setShareWorking] = useState(false);
	const [renewTarget, setRenewTarget] = useState<ShareTokenAdminView | null>(
		null,
	);
	const [renewDays, setRenewDays] = useState("7");
	const [renewResetUses, setRenewResetUses] = useState(false);
	const [renewWorking, setRenewWorking] = useState(false);
	const [renewError, setRenewError] = useState<string | null>(null);
	const [shareError, setShareError] = useState<string | null>(null);
	const [shareNotice, setShareNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		setStatusFilter(search.status ?? "all");
	}, [search.status]);

	const changeStatusFilter = (value: StatusFilter) => {
		setStatusFilter(value);
		void navigate({
			to: "/settings/manage",
			search: { status: value === "all" ? undefined : value },
			replace: true,
		});
	};

	const switchTab = (nextTab: ManageTab) => {
		void navigate({
			to: "/settings/manage",
			search:
				nextTab === "posts" ? { status: search.status } : { tab: nextTab },
			replace: true,
		});
	};

	async function handleRenewShareToken() {
		if (!renewTarget) return;
		const days = Number(renewDays);
		if (!Number.isInteger(days) || days < 1 || days > 365) {
			setRenewError(m.blog_manage_share_renew_invalid_days());
			return;
		}
		setRenewWorking(true);
		setRenewError(null);
		setShareNotice(null);
		try {
			const result = await renewShareTokenFn({
				data: {
					id: renewTarget.id,
					expiresInDays: days,
					resetUsedCount: renewResetUses,
				},
			});
			setShareNotice(
				m.blog_manage_share_renewed_notice({
					date: formatShareDate(result.token.expiresAt),
				}),
			);
			setRenewTarget(null);
			await router.invalidate();
		} catch (renewErr) {
			setRenewError(
				renewErr instanceof Error
					? renewErr.message
					: m.blog_manage_share_action_failed(),
			);
		} finally {
			setRenewWorking(false);
		}
	}

	async function handleShareAction() {
		if (!shareTarget) return;
		setShareWorking(true);
		setShareError(null);
		setShareNotice(null);
		try {
			if (shareTarget.action === "revoke") {
				await revokeShareTokenFn({ data: { id: shareTarget.token.id } });
				setShareNotice(m.blog_manage_share_revoked_notice());
			} else {
				await deleteShareTokenFn({ data: { id: shareTarget.token.id } });
				setShareNotice(m.blog_manage_share_deleted_notice());
			}
			setShareTarget(null);
			await router.invalidate();
		} catch (shareActionError) {
			setShareError(
				shareActionError instanceof Error
					? shareActionError.message
					: m.blog_manage_share_action_failed(),
			);
		} finally {
			setShareWorking(false);
		}
	}

	if (!loaderData.allowed) {
		return (
			<div className="page-wrap pt-14 pb-24">
				<OwnerOnlyNotice />
			</div>
		);
	}

	const posts = loaderData.posts as AdminPost[];
	const shareTokens = loaderData.shareTokens as ShareTokenAdminView[];
	const profile = loaderData.profile as SiteProfileData | null;
	const adminProjects = loaderData.adminProjects;
	const adminUsers = loaderData.users;
	const pendingCount = posts.filter(
		(post) => post.status === "pending_review",
	).length;
	const keyword = query.trim().toLowerCase();
	const filtered = posts.filter((post) => {
		if (statusFilter !== "all" && post.status !== statusFilter) return false;
		if (!keyword) return true;
		return (
			post.title.toLowerCase().includes(keyword) ||
			post.slug.toLowerCase().includes(keyword) ||
			post.tags.some((tag) => tag.toLowerCase().includes(keyword))
		);
	});

	async function handleApprove(post: AdminPost) {
		setReviewing(`approve:${post.slug}`);
		setError(null);
		setNotice(null);
		try {
			await reviewPostFn({ data: { slug: post.slug, action: "approve" } });
			setNotice(m.review_approved_notice({ title: post.title || post.slug }));
			await router.invalidate();
		} catch (reviewError) {
			setError(
				reviewError instanceof Error ? reviewError.message : m.review_error(),
			);
		} finally {
			setReviewing(null);
		}
	}

	async function handleReject() {
		if (!rejectTarget) return;
		setReviewing(`reject:${rejectTarget.slug}`);
		setError(null);
		setNotice(null);
		try {
			await reviewPostFn({
				data: {
					slug: rejectTarget.slug,
					action: "reject",
					note: rejectNote.trim() || undefined,
				},
			});
			setNotice(m.review_rejected_notice({ title: rejectTarget.title }));
			setRejectTarget(null);
			setRejectNote("");
			await router.invalidate();
		} catch (reviewError) {
			setError(
				reviewError instanceof Error ? reviewError.message : m.review_error(),
			);
		} finally {
			setReviewing(null);
		}
	}

	async function handleDelete() {
		if (!deleteTarget) return;
		setDeleting(true);
		setError(null);
		setNotice(null);
		try {
			const result = await deletePostFn({ data: { slug: deleteTarget.slug } });
			setDeleteTarget(null);
			const base = m.blog_manage_deleted({ slug: result.slug });
			setNotice(
				result.warnings.length > 0
					? `${base} · ${m.blog_manage_warning({
							detail: result.warnings.join("; "),
						})}`
					: base,
			);
			await router.invalidate();
		} catch (deleteError) {
			setError(
				deleteError instanceof Error
					? deleteError.message
					: m.blog_manage_delete_error(),
			);
		} finally {
			setDeleting(false);
		}
	}

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.blog_manage_kicker()}
				title={m.blog_manage_title()}
				sub={m.blog_manage_sub()}
				action={
					isPrimaryOwner ? (
						<Button asChild variant="outline" size="sm">
							<Link to="/settings/about" preload="intent">
								<Pencil size={14} aria-hidden="true" />
								{m.blog_manage_edit_about()}
							</Link>
						</Button>
					) : undefined
				}
			/>

			<nav
				aria-label={m.blog_manage_tabs_aria()}
				className="rise-in island-shell mt-6 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1"
			>
				{(
					[
						{
							key: "posts",
							label: m.blog_manage_tab_posts(),
							icon: FileText,
							count: posts.length,
						},
						{
							key: "shares",
							label: m.blog_manage_tab_shares(),
							icon: Share2,
							count: shareTokens.length,
						},
						...(isPrimaryOwner
							? [
									{
										key: "profile" as const,
										label: m.blog_manage_tab_profile(),
										icon: UserRound,
										count: null,
									},
									{
										key: "projects" as const,
										label: m.blog_manage_tab_projects(),
										icon: FolderGit2,
										count: adminProjects.length,
									},
									{
										key: "experience" as const,
										label: m.blog_manage_tab_experience(),
										icon: Briefcase,
										count: adminExperiences.length,
									},
								]
							: []),
						{
							key: "users",
							label: "用户管理",
							icon: UsersRound,
							count: adminUsers.length,
						},
						...(canManageAnnouncements
							? [
									{
										key: "announcements" as const,
										label: "通知消息",
										icon: Megaphone,
										count: announcements.length,
									},
								]
							: []),
					] satisfies Array<{
						key: ManageTab;
						label: string;
						icon: LucideIcon;
						count: number | null;
					}>
				).map(({ key, label, icon: Icon, count }) => {
					const active = tab === key;
					return (
						<button
							key={key}
							type="button"
							onClick={() => switchTab(key)}
							aria-current={active ? "page" : undefined}
							className={cn(
								"inline-flex items-center gap-2 rounded-full border px-4 py-2 font-mono text-xs transition-colors",
								active
									? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
									: "border-transparent text-(--ink-soft) hover:text-(--ink)",
							)}
						>
							<Icon size={14} aria-hidden="true" />
							{label}
							{count !== null && (
								<span className="text-(--ink-soft)">/ {count}</span>
							)}
						</button>
					);
				})}
			</nav>

			{tab === "shares" ? (
				<div className="mt-10 space-y-5">
					{shareNotice && (
						<div className="rounded-xl border border-(--line-strong) bg-(--chip-bg) px-4 py-3 text-sm text-(--sakura)">
							{shareNotice}
						</div>
					)}
					<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<p className="max-w-2xl text-sm leading-7 text-(--ink-soft)">
								{m.blog_manage_share_desc()}
							</p>
							<span className="font-mono text-xs text-(--ink-soft)">
								{m.blog_manage_share_count({
									count: `${shareTokens.length}`,
								})}
							</span>
						</div>
					</Card>
					{shareTokens.length === 0 ? (
						<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
							{m.blog_manage_share_empty()}
						</Card>
					) : (
						<div className="space-y-3">
							{shareTokens.map((token) => {
								const percent =
									token.maxUses > 0
										? Math.min(
												100,
												Math.round((token.usedCount / token.maxUses) * 100),
											)
										: 100;
								return (
									<Card
										key={token.id}
										className="island-shell hud-corners rounded-2xl p-4 md:p-5"
									>
										<div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
											<div className="min-w-0 flex-1">
												<div className="flex flex-wrap items-center gap-2">
													<Badge
														variant="outline"
														className={cn(
															"font-mono text-[0.62rem]",
															shareStatusClass(token.status),
														)}
													>
														{shareStatusLabel(token.status, m)}
													</Badge>
													{!token.postAvailable && (
														<Badge
															variant="outline"
															className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.6rem] text-(--ink-soft)"
														>
															{m.blog_manage_share_post_unavailable()}
														</Badge>
													)}
													<span className="font-mono text-[0.66rem] text-(--ink-soft)">
														#{token.shortId}
													</span>
												</div>
												<h2 className="display-title mt-2 truncate text-base font-bold text-(--ink)">
													{token.postTitle || token.postSlug}
												</h2>
												<p className="mt-1 font-mono text-xs text-(--ink-soft)">
													/{token.postSlug}
												</p>
												<div className="mt-3 max-w-md">
													<div className="flex items-center justify-between gap-2 font-mono text-[0.66rem] text-(--ink-soft)">
														<span>
															{m.blog_manage_share_used({
																used: `${token.usedCount}`,
																max: `${token.maxUses}`,
																remaining: `${token.remainingUses}`,
															})}
														</span>
														<span>{percent}%</span>
													</div>
													<div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-(--chip-bg)">
														<div
															className="h-full rounded-full bg-(--sakura)"
															style={{ width: `${percent}%` }}
														/>
													</div>
												</div>
												<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.66rem] leading-5 text-(--ink-soft)">
													{token.sharerName && (
														<span>
															{m.blog_manage_share_sharer({
																name: token.sharerName,
															})}
														</span>
													)}
													<span>
														{m.blog_manage_share_created_at({
															date: formatShareDate(token.createdAt),
														})}
													</span>
													<span>
														{m.blog_manage_share_expires_at({
															date: formatShareDate(token.expiresAt),
														})}
													</span>
													<span>
														{token.lastUsedAt
															? m.blog_manage_share_last_used({
																	date: formatShareDate(token.lastUsedAt),
																})
															: m.blog_manage_share_never_used()}
													</span>
													<span>
														{m.blog_manage_share_id({ id: token.shortId })}
													</span>
												</div>
											</div>
											<div className="flex flex-wrap items-center gap-2 md:justify-end">
												{token.postAvailable && (
													<Button asChild size="sm" variant="outline">
														<Link
															to="/blog/$slug"
															params={{ slug: token.postSlug }}
															preload="intent"
														>
															<Eye aria-hidden="true" />
															{m.blog_manage_view()}
														</Link>
													</Button>
												)}
												{token.status !== "revoked" && (
													<Button
														type="button"
														size="sm"
														variant="outline"
														onClick={() => {
															setRenewError(null);
															setShareNotice(null);
															setRenewDays("7");
															setRenewResetUses(token.status === "exhausted");
															setRenewTarget(token);
														}}
													>
														<RefreshCw aria-hidden="true" />
														{m.blog_manage_share_renew()}
													</Button>
												)}
												{token.status === "active" ? (
													<Button
														type="button"
														size="sm"
														variant="outline"
														className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
														onClick={() => {
															setShareError(null);
															setShareNotice(null);
															setShareTarget({ token, action: "revoke" });
														}}
													>
														<X aria-hidden="true" />
														{m.blog_manage_share_revoke()}
													</Button>
												) : (
													<Button
														type="button"
														size="sm"
														variant="outline"
														className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
														onClick={() => {
															setShareError(null);
															setShareNotice(null);
															setShareTarget({ token, action: "delete" });
														}}
													>
														<Trash2 aria-hidden="true" />
														{m.blog_manage_share_delete()}
													</Button>
												)}
											</div>
										</div>
									</Card>
								);
							})}
						</div>
					)}
				</div>
			) : tab === "profile" ? (
				<div className="mt-10">
					{profile ? <AdminProfilePanel initial={profile} /> : null}
				</div>
			) : tab === "projects" ? (
				<div className="mt-10">
					<AdminProjectsPanel initial={adminProjects} />
				</div>
			) : tab === "experience" ? (
				<div className="mt-10">
					<AdminExperiencePanel initial={adminExperiences} />
				</div>
			) : tab === "users" ? (
				<div className="mt-10">
					<AdminUsersPanel initial={adminUsers} />
				</div>
			) : tab === "announcements" ? (
				<div className="mt-10">
					<AdminAnnouncementsPanel initial={announcements} />
				</div>
			) : (
				<div className="mt-10 space-y-5">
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
							<div className="flex flex-wrap items-center gap-2">
								<label className="relative">
									<span className="sr-only">
										{m.blog_manage_search_placeholder()}
									</span>
									<Search
										size={15}
										aria-hidden="true"
										className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--ink-soft)"
									/>
									<input
										value={query}
										onChange={(event) => setQuery(event.target.value)}
										placeholder={m.blog_manage_search_placeholder()}
										className="w-64 max-w-full rounded-xl border border-(--line) bg-(--chip-bg) py-2 pr-3 pl-9 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)"
									/>
								</label>
								<div className="flex items-center gap-1 rounded-lg border border-(--line) bg-(--chip-bg) p-1">
									{(
										[
											["all", m.blog_manage_filter_all()],
											["published", m.blog_manage_filter_published()],
											[
												"pending_review",
												pendingCount > 0
													? `${m.editor_status_pending_review()} (${pendingCount})`
													: m.editor_status_pending_review(),
											],
											["draft", m.blog_manage_filter_draft()],
										] as const
									).map(([value, label]) => (
										<button
											key={value}
											type="button"
											onClick={() => changeStatusFilter(value)}
											className={cn(
												"rounded-md px-3 py-1.5 text-xs transition-colors",
												statusFilter === value
													? "bg-(--sakura)/15 text-(--sakura)"
													: "text-(--ink-soft) hover:text-(--ink)",
											)}
										>
											{label}
										</button>
									))}
								</div>
							</div>
							<div className="flex items-center gap-3">
								<span className="font-mono text-xs text-(--ink-soft)">
									{m.blog_manage_count({ count: `${filtered.length}` })}
								</span>
								<Button asChild size="sm">
									<Link to="/blog/new" preload="intent">
										<Plus aria-hidden="true" />
										{m.blog_manage_new()}
									</Link>
								</Button>
							</div>
						</div>
					</Card>

					{filtered.length === 0 ? (
						<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
							{m.blog_manage_empty()}
						</Card>
					) : (
						<div className="space-y-3">
							{filtered.map((post) => (
								<Card
									key={post.slug}
									className="island-shell hud-corners rounded-2xl p-4 md:p-5"
								>
									<div className="flex flex-col gap-4 md:flex-row md:items-center">
										{post.coverImage ? (
											<img
												src={post.coverImage}
												alt=""
												loading="lazy"
												className="aspect-[1200/630] w-full rounded-xl border border-(--line) object-cover md:w-44 md:shrink-0"
											/>
										) : (
											<div className="flex aspect-[1200/630] w-full items-center justify-center rounded-xl border border-dashed border-(--line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft) md:w-44 md:shrink-0">
												{adminStatusLabel(post.status, m)}
											</div>
										)}
										<div className="min-w-0 flex-1">
											<div className="flex flex-wrap items-center gap-2">
												<Badge
													variant="outline"
													className={cn(
														"font-mono text-[0.65rem]",
														post.status === "published"
															? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
															: post.status === "pending_review"
																? "border-sky-400/40 bg-sky-500/10 text-sky-200"
																: "border-amber-400/40 bg-amber-500/10 text-amber-200",
													)}
												>
													{adminStatusLabel(post.status, m)}
												</Badge>
												<Badge
													variant="outline"
													className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{post.visibility === "private"
														? m.my_posts_visibility_private()
														: m.my_posts_visibility_public()}
												</Badge>
												<span className="font-mono text-[0.68rem] text-(--ink-soft)">
													{post.date}
												</span>
												<span className="font-mono text-[0.68rem] text-(--ink-soft)">
													{m.blog_manage_updated({
														date: post.updatedAt.slice(0, 10),
													})}
												</span>
												<span className="inline-flex items-center gap-1 font-mono text-[0.68rem] text-(--ink-soft)">
													<Eye size={11} aria-hidden="true" />
													{m.blog_views({ count: `${post.viewCount ?? 0}` })}
												</span>
											</div>
											<h2 className="display-title mt-2 truncate text-lg font-bold text-(--ink)">
												{post.title || post.slug}
											</h2>
											<p className="mt-1 font-mono text-xs text-(--ink-soft)">
												/{post.slug}
											</p>
											{post.reviewNote && (
												<p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-100">
													{m.my_posts_review_note({ note: post.reviewNote })}
												</p>
											)}
											{post.tags.length > 0 && (
												<div className="mt-2 flex flex-wrap gap-1.5">
													{post.tags.map((tag) => (
														<Badge
															key={tag}
															variant="outline"
															className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.65rem] text-(--ink-soft)"
														>
															{tag}
														</Badge>
													))}
												</div>
											)}
										</div>
										<div className="flex flex-wrap items-center gap-2 md:justify-end">
											{post.status === "pending_review" && (
												<>
													<Button
														type="button"
														size="sm"
														disabled={Boolean(reviewing)}
														onClick={() => void handleApprove(post)}
													>
														{reviewing === `approve:${post.slug}` ? (
															<Loader2
																className="animate-spin"
																aria-hidden="true"
															/>
														) : (
															<Check aria-hidden="true" />
														)}
														{m.review_approve()}
													</Button>
													<Button
														type="button"
														size="sm"
														variant="outline"
														className="border-red-400/40 text-red-300 hover:bg-red-500/10"
														disabled={Boolean(reviewing)}
														onClick={() => {
															setRejectNote("");
															setRejectTarget(post);
														}}
													>
														<X aria-hidden="true" />
														{m.review_reject()}
													</Button>
												</>
											)}
											{post.status === "published" && (
												<Button asChild size="sm" variant="outline">
													<Link
														to="/blog/$slug"
														params={{ slug: post.slug }}
														preload="intent"
													>
														<Eye aria-hidden="true" />
														{m.blog_manage_view()}
													</Link>
												</Button>
											)}
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => {
													setError(null);
													setNotice(null);
													setCollabTarget(post);
												}}
											>
												<UsersRound aria-hidden="true" />
												{m.editor_collab_manage_button()}
											</Button>
											<Button asChild size="sm" variant="outline">
												<Link
													to="/blog/edit/$slug"
													params={{ slug: post.slug }}
													preload="intent"
												>
													<Pencil aria-hidden="true" />
													{m.blog_manage_edit()}
												</Link>
											</Button>
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
												onClick={() => {
													setError(null);
													setNotice(null);
													setDeleteTarget(post);
												}}
											>
												<Trash2 aria-hidden="true" />
												{m.blog_manage_delete()}
											</Button>
										</div>
									</div>
								</Card>
							))}
						</div>
					)}
				</div>
			)}

			<Dialog
				open={Boolean(deleteTarget)}
				onOpenChange={(open) => {
					if (!open && !deleting) setDeleteTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.blog_manage_delete_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.blog_manage_delete_desc({
							title: deleteTarget?.title || deleteTarget?.slug || "",
						})}
					</DialogDescription>
					<div className="mt-6 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={deleting}
							onClick={() => setDeleteTarget(null)}
						>
							{m.blog_manage_delete_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={deleting}
							onClick={() => void handleDelete()}
						>
							{deleting && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{deleting
								? m.blog_manage_deleting()
								: m.blog_manage_delete_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(rejectTarget)}
				onOpenChange={(open) => {
					if (!open) setRejectTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.review_reject_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.review_reject_desc({
							title: rejectTarget?.title || rejectTarget?.slug || "",
						})}
					</DialogDescription>
					<label className="mt-4 block">
						<span className="island-kicker mb-2 block">
							{m.review_note_label()}
						</span>
						<textarea
							value={rejectNote}
							onChange={(event) => setRejectNote(event.target.value)}
							rows={4}
							maxLength={1000}
							placeholder={m.review_note_placeholder()}
							className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
						/>
					</label>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={Boolean(reviewing)}
							onClick={() => setRejectTarget(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={Boolean(reviewing)}
							onClick={() => void handleReject()}
						>
							{reviewing?.startsWith("reject:") && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{m.review_reject_submit()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<AdminCollaboratorDialog
				slug={collabTarget?.slug ?? ""}
				title={collabTarget?.title || collabTarget?.slug || ""}
				open={Boolean(collabTarget)}
				onOpenChange={(open) => {
					if (!open) setCollabTarget(null);
				}}
			/>

			<Dialog
				open={Boolean(shareTarget)}
				onOpenChange={(open) => {
					if (!open && !shareWorking) setShareTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>
						{shareTarget?.action === "delete"
							? m.blog_manage_share_delete_title()
							: m.blog_manage_share_revoke_title()}
					</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{shareTarget?.action === "delete"
							? m.blog_manage_share_delete_desc()
							: m.blog_manage_share_revoke_desc()}
					</DialogDescription>
					{shareTarget && (
						<p className="mt-3 font-mono text-xs text-(--ink-soft)">
							/{shareTarget.token.postSlug} · #{shareTarget.token.shortId}
						</p>
					)}
					{shareError && (
						<p className="mt-2 text-xs text-red-300">{shareError}</p>
					)}
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={shareWorking}
							onClick={() => setShareTarget(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={shareWorking}
							onClick={() => void handleShareAction()}
						>
							{shareWorking && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{shareWorking
								? m.blog_manage_share_working()
								: shareTarget?.action === "delete"
									? m.blog_manage_share_confirm_delete()
									: m.blog_manage_share_confirm_revoke()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(renewTarget)}
				onOpenChange={(open) => {
					if (!open && !renewWorking) setRenewTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.blog_manage_share_renew_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.blog_manage_share_renew_desc()}
					</DialogDescription>
					{renewTarget && (
						<div className="mt-3 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
							<p>
								/{renewTarget.postSlug} · #{renewTarget.shortId}
							</p>
							<p className="mt-1">
								{m.blog_manage_share_current_expires({
									date: formatShareDate(renewTarget.expiresAt),
								})}
							</p>
							<p className="mt-1">
								{m.blog_manage_share_used({
									used: `${renewTarget.usedCount}`,
									max: `${renewTarget.maxUses}`,
									remaining: `${renewTarget.remainingUses}`,
								})}
							</p>
						</div>
					)}
					<label className="mt-4 block">
						<span className="island-kicker mb-2 block">
							{m.blog_manage_share_renew_days_label()}
						</span>
						<input
							type="number"
							min={1}
							max={365}
							value={renewDays}
							onChange={(event) => setRenewDays(event.target.value)}
							className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
						/>
					</label>
					<div className="mt-3 flex flex-wrap items-center gap-2">
						{([7, 30, 90, 365] as const).map((days) => (
							<button
								key={days}
								type="button"
								onClick={() => setRenewDays(String(days))}
								className={cn(
									"rounded-lg border px-2.5 py-1 font-mono text-[0.64rem] transition-colors",
									renewDays === String(days)
										? "border-(--sakura)/50 bg-(--sakura)/10 text-(--sakura)"
										: "border-(--chip-line) text-(--ink-soft) hover:text-(--ink)",
								)}
							>
								+{days}d
							</button>
						))}
					</div>
					<label className="mt-4 flex items-start gap-2.5 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5">
						<input
							type="checkbox"
							checked={renewResetUses}
							onChange={(event) => setRenewResetUses(event.target.checked)}
							className="mt-0.5 accent-(--sakura)"
						/>
						<span>
							<span className="block text-xs font-medium text-(--ink)">
								{m.blog_manage_share_renew_reset_label()}
							</span>
							<span className="mt-0.5 block text-[0.68rem] leading-5 text-(--ink-soft)">
								{m.blog_manage_share_renew_reset_hint()}
							</span>
						</span>
					</label>
					{renewError && (
						<p className="mt-2 text-xs text-red-300">{renewError}</p>
					)}
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={renewWorking}
							onClick={() => setRenewTarget(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							disabled={renewWorking}
							onClick={() => void handleRenewShareToken()}
						>
							{renewWorking && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{renewWorking
								? m.blog_manage_share_renew_working()
								: m.blog_manage_share_renew_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
