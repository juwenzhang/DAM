import {
	type ErrorComponentProps,
	Link,
	useRouter,
} from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, Home, RefreshCw } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";

const SKELETON_SLOTS = [
	"slot-0",
	"slot-1",
	"slot-2",
	"slot-3",
	"slot-4",
	"slot-5",
	"slot-6",
	"slot-7",
	"slot-8",
	"slot-9",
	"slot-10",
	"slot-11",
] as const;

/** 取前 count 个稳定 key，避免把数组下标当 React key */
function slots(count: number): readonly string[] {
	return SKELETON_SLOTS.slice(0, count);
}

/** 骨架块：配合 styles.css 里的 .skeleton 流光动画 */
function Bone({
	className = "",
	style,
}: {
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<span
			aria-hidden="true"
			className={`skeleton block ${className}`}
			style={style}
		/>
	);
}

function SkeletonPage({
	children,
	label,
}: {
	children: ReactNode;
	label: string;
}) {
	return (
		<div className="page-wrap pt-14 pb-24" aria-busy="true" aria-live="polite">
			<span className="sr-only">{label}</span>
			{children}
		</div>
	);
}

/** 通用页头骨架：kicker + 标题 + 副标题 + 分割线 */
function HeaderBones() {
	return (
		<div>
			<Bone className="h-3 w-28 rounded-full" />
			<Bone className="mt-5 h-10 w-56 max-w-[70%] rounded-xl md:h-14 md:w-72" />
			<Bone className="mt-4 h-3 w-64 max-w-full rounded-full" />
			<Bone className="mt-8 h-px w-full rounded-none opacity-60" />
		</div>
	);
}

/** 统计条骨架 */
function StatBones({ count = 4 }: { count?: number }) {
	return (
		<div className="island-shell hud-corners mt-14 rounded-xl px-6 py-5">
			<div
				className="grid grid-cols-2 gap-5"
				style={{
					gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
				}}
			>
				{slots(count).map((key) => (
					<div key={key}>
						<Bone className="h-2.5 w-14 rounded-full" />
						<Bone className="mt-2.5 h-3.5 w-20 rounded-full" />
					</div>
				))}
			</div>
		</div>
	);
}

/** 卡片骨架（博客 / 作品集卡片） */
function CardBones({ lines = 2 }: { lines?: number }) {
	return (
		<div className="island-shell hud-corners rounded-2xl p-6 md:p-7">
			<div className="flex items-center justify-between gap-3">
				<Bone className="h-3 w-24 rounded-full" />
				<Bone className="h-5 w-14 rounded-full" />
			</div>
			<Bone className="mt-5 h-5 w-2/3 rounded-lg" />
			{slots(lines).map((key, index) => (
				<Bone
					key={key}
					className={`mt-3 h-3 rounded-full ${index === lines - 1 ? "w-3/5" : "w-full"}`}
				/>
			))}
			<div className="mt-6 flex gap-2">
				<Bone className="h-5 w-16 rounded-full" />
				<Bone className="h-5 w-20 rounded-full" />
			</div>
		</div>
	);
}

/** 通用页面骨架（router 默认 pendingComponent） */
export function PageSkeleton() {
	const m = useM();
	return (
		<SkeletonPage label={m.skeleton_page_loading()}>
			<HeaderBones />
			<StatBones />
			<div className="mt-10 grid gap-5 md:grid-cols-2">
				<CardBones />
				<CardBones />
				<CardBones />
				<CardBones />
			</div>
		</SkeletonPage>
	);
}

/** 首页骨架：Hero + 跑马灯 + 统计 + 入口卡片 */
export function HomeSkeleton() {
	const m = useM();
	return (
		<SkeletonPage label={m.skeleton_home_loading()}>
			<div className="grid items-center gap-12 md:grid-cols-[1fr_auto]">
				<div>
					<div className="flex items-center gap-4">
						<Bone className="h-3 w-32 rounded-full" />
						<Bone className="h-3 w-16 rounded-full" />
					</div>
					<Bone className="mt-6 h-11 w-4/5 max-w-md rounded-xl md:h-16" />
					<Bone className="mt-4 h-11 w-full max-w-xl rounded-xl md:h-16" />
					<Bone className="mt-6 h-3 w-full max-w-md rounded-full" />
					<Bone className="mt-2.5 h-3 w-4/5 max-w-sm rounded-full" />
					<div className="mt-8 flex gap-3">
						<Bone className="h-11 w-32 rounded-full" />
						<Bone className="h-11 w-32 rounded-full" />
					</div>
				</div>
				<div className="justify-self-center md:justify-self-end">
					<Bone className="h-40 w-40 rounded-full md:h-52 md:w-52" />
					<Bone className="mx-auto mt-5 h-3 w-32 rounded-full" />
				</div>
			</div>
			<div className="mt-12 flex flex-wrap gap-3">
				{slots(8).map((key) => (
					<Bone key={key} className="h-9 w-24 rounded-full" />
				))}
			</div>
			<StatBones />
			<div className="mt-16">
				<Bone className="h-6 w-24 rounded-lg" />
				<div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{slots(6).map((key) => (
						<Bone key={key} className="h-28 rounded-xl" />
					))}
				</div>
			</div>
			<div className="island-shell hud-corners mt-8 rounded-2xl p-6">
				<Bone className="h-4 w-24 rounded-full" />
				<Bone className="mt-5 h-40 w-full rounded-xl" />
			</div>
			<div className="mt-16">
				<Bone className="h-6 w-24 rounded-lg" />
				<div className="mt-6">
					<CardBones />
				</div>
			</div>
		</SkeletonPage>
	);
}

/** 博客列表骨架 */
export function BlogListSkeleton() {
	const m = useM();
	return (
		<SkeletonPage label={m.skeleton_blog_list_loading()}>
			<HeaderBones />
			<StatBones count={3} />
			<div className="mt-10 space-y-5">
				<CardBones />
				<CardBones />
				<CardBones />
			</div>
		</SkeletonPage>
	);
}

/** 博客详情骨架 */
export function BlogDetailSkeleton() {
	const m = useM();
	return (
		<SkeletonPage label={m.skeleton_blog_detail_loading()}>
			<Bone className="h-3 w-28 rounded-full" />
			<div className="mt-7 flex items-center justify-between gap-3">
				<Bone className="h-3 w-24 rounded-full" />
				<Bone className="h-5 w-16 rounded-full" />
			</div>
			<Bone className="mt-5 h-10 w-4/5 rounded-xl md:h-14" />
			<Bone className="mt-4 h-5 w-2/3 rounded-xl" />
			<Bone className="mt-8 h-px w-full rounded-none opacity-60" />
			<div className="mt-10 space-y-3.5">
				{slots(7).map((key, index) => (
					<Bone
						key={key}
						className={`h-4 rounded-full ${index % 3 === 2 ? "w-3/5" : "w-full"}`}
					/>
				))}
				<Bone className="mt-6 h-36 w-full rounded-xl" />
				{slots(4).map((key, index) => (
					<Bone
						key={key}
						className={`h-4 rounded-full ${index === 3 ? "w-1/2" : "w-full"}`}
					/>
				))}
			</div>
		</SkeletonPage>
	);
}

/** 作品集 GitHub 列表骨架（布局页头与 tabs 由父路由提供） */
export function ProjectsSkeleton() {
	const m = useM();
	return (
		<div aria-busy="true" aria-live="polite">
			<span className="sr-only">{m.skeleton_projects_loading()}</span>
			<StatBones count={5} />
			<div className="island-shell hud-corners mt-6 rounded-2xl p-5 md:p-6">
				<Bone className="h-5 w-32 rounded-lg" />
				<Bone className="mt-2 h-3 w-48 rounded-full" />
				<Bone className="mt-5 h-56 w-full rounded-xl" />
			</div>
			<div className="mt-8 flex items-center justify-between gap-4">
				<Bone className="h-3 w-40 rounded-full" />
				<Bone className="h-9 w-56 rounded-full" />
			</div>
			<div className="mt-6 grid gap-5 md:grid-cols-2">
				<CardBones />
				<CardBones />
				<CardBones />
				<CardBones />
			</div>
		</div>
	);
}

/** 项目详情布局骨架（头部 + 标签导航） */
export function RepoLayoutSkeleton() {
	const m = useM();
	return (
		<SkeletonPage label={m.skeleton_repo_layout_loading()}>
			<Bone className="h-3 w-20 rounded-full" />
			<div className="island-shell hud-corners mt-6 rounded-2xl p-6 md:p-8">
				<div className="flex items-center justify-between gap-3">
					<Bone className="h-3 w-36 rounded-full" />
					<Bone className="h-3 w-20 rounded-full" />
				</div>
				<Bone className="mt-5 h-10 w-2/3 max-w-sm rounded-xl" />
				<Bone className="mt-3 h-3 w-40 rounded-full" />
				<Bone className="mt-5 h-4 w-full rounded-full" />
				<Bone className="mt-2.5 h-4 w-3/5 rounded-full" />
				<div className="mt-6 flex gap-2 border-t border-(--line) pt-4">
					<Bone className="h-5 w-16 rounded-full" />
					<Bone className="h-5 w-20 rounded-full" />
					<Bone className="h-5 w-14 rounded-full" />
				</div>
			</div>
			<div className="island-shell mt-6 inline-flex gap-1 rounded-full p-1">
				<Bone className="h-7 w-16 rounded-full" />
				<Bone className="h-7 w-16 rounded-full" />
				<Bone className="h-7 w-16 rounded-full" />
			</div>
			<div className="mt-6">
				<Bone className="h-6 w-24 rounded-lg" />
				<Bone className="mt-2 h-3 w-40 rounded-full" />
				<div className="island-shell hud-corners mt-4 rounded-2xl p-5">
					<Bone className="h-64 w-full rounded-xl" />
				</div>
			</div>
		</SkeletonPage>
	);
}

/** 项目概览子路由骨架（活跃度 + 提交记录） */
export function RepoOverviewSkeleton() {
	const m = useM();
	return (
		<div aria-busy="true" aria-live="polite" className="mt-6">
			<span className="sr-only">{m.skeleton_repo_overview_loading()}</span>
			<Bone className="h-6 w-24 rounded-lg" />
			<Bone className="mt-2 h-3 w-40 rounded-full" />
			<div className="island-shell hud-corners mt-4 rounded-2xl p-4 md:p-5">
				<Bone className="h-64 w-full rounded-xl" />
			</div>
			<Bone className="mt-8 h-6 w-24 rounded-lg" />
			<Bone className="mt-2 h-3 w-48 rounded-full" />
			<div className="mt-6 space-y-3">
				{slots(5).map((key) => (
					<div key={key} className="island-shell hud-corners rounded-xl p-4">
						<Bone className="h-4 w-4/5 rounded-full" />
						<Bone className="mt-2.5 h-2.5 w-1/2 rounded-full" />
					</div>
				))}
			</div>
		</div>
	);
}

/** README 骨架 */
export function ReadmeSkeleton() {
	const m = useM();
	return (
		<div aria-busy="true" aria-live="polite" className="mt-6">
			<span className="sr-only">{m.skeleton_readme_loading()}</span>
			<div className="island-shell hud-corners rounded-2xl p-6 md:p-10">
				<div className="border-b border-(--line) pb-4">
					<Bone className="h-3 w-20 rounded-full" />
					<Bone className="mt-2 h-6 w-36 rounded-lg" />
				</div>
				<div className="mt-6 space-y-3.5">
					{slots(8).map((key, index) => (
						<Bone
							key={key}
							className={`h-4 rounded-full ${index % 4 === 3 ? "w-2/3" : "w-full"}`}
						/>
					))}
					<Bone className="mt-5 h-28 w-full rounded-xl" />
					{slots(4).map((key, index) => (
						<Bone
							key={key}
							className={`h-4 rounded-full ${index === 3 ? "w-1/2" : "w-full"}`}
						/>
					))}
				</div>
			</div>
		</div>
	);
}

/** 代码浏览器骨架 */
export function CodeSkeleton() {
	const m = useM();
	return (
		<div aria-busy="true" aria-live="polite" className="mt-6">
			<span className="sr-only">{m.skeleton_code_loading()}</span>
			<div className="island-shell hud-corners overflow-hidden rounded-2xl">
				<div className="border-b border-(--line) px-4 py-3">
					<Bone className="h-3.5 w-48 rounded-full" />
				</div>
				<div className="divide-y divide-(--line)">
					{slots(8).map((key) => (
						<div
							key={key}
							className="flex items-center justify-between gap-4 px-4 py-3"
						>
							<Bone className="h-4 w-1/3 rounded-full" />
							<Bone className="h-3 w-24 rounded-full" />
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

/** 路由级错误兜底：loader / 渲染异常时展示，可重试或回首页 */
export function RouteError({ error, reset }: ErrorComponentProps) {
	const router = useRouter();
	const m = useM();
	const message =
		error instanceof Error && error.message ? error.message : m.error_unknown();

	const retry = () => {
		reset();
		router.invalidate();
	};

	return (
		<div className="page-wrap py-24">
			<div
				role="alert"
				className="island-shell hud-corners mx-auto max-w-xl rounded-2xl p-8 text-center"
			>
				<span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
					<AlertTriangle size={22} aria-hidden="true" />
				</span>
				<p className="island-kicker mt-6">{m.error_kicker()}</p>
				<h1 className="display-title mt-3 text-2xl font-bold text-(--ink)">
					{m.error_heading()}
				</h1>
				<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
					{m.error_body()}
				</p>
				<p className="mt-2 font-mono text-[0.68rem] break-all text-(--ink-soft)">
					{message}
				</p>
				<div className="mt-8 flex flex-wrap justify-center gap-3">
					<Button onClick={retry}>
						<RefreshCw size={14} aria-hidden="true" />
						{m.error_retry()}
					</Button>
					<Button asChild variant="outline" className="border-(--line-strong)">
						<Link to="/">
							<Home size={14} aria-hidden="true" />
							{m.error_back_home()}
						</Link>
					</Button>
				</div>
			</div>
		</div>
	);
}

interface NotFoundPanelProps {
	kicker?: string;
	title: string;
	description: string;
	backTo: "/" | "/blog" | "/about/projects" | "/about/projects/github";
	backLabel: string;
}

/** 404 面板：通用 / 博客 / 项目详情复用 */
export function NotFoundPanel({
	kicker = "404",
	title,
	description,
	backTo,
	backLabel,
}: NotFoundPanelProps) {
	return (
		<div className="page-wrap py-28 text-center">
			<p className="island-kicker">{kicker}</p>
			<h1 className="display-title mt-4 text-3xl font-bold text-(--ink)">
				{title}
			</h1>
			<p className="mt-3 text-sm leading-7 text-(--ink-soft)">{description}</p>
			<Button asChild className="mt-8">
				<Link to={backTo}>
					<ArrowLeft size={14} aria-hidden="true" />
					{backLabel}
				</Link>
			</Button>
		</div>
	);
}

/** 根级默认 404 */
export function RouteNotFound() {
	const m = useM();
	return (
		<NotFoundPanel
			title={m.not_found_heading()}
			description={m.not_found_body()}
			backTo="/"
			backLabel={m.not_found_back_home()}
		/>
	);
}

export function BlogNotFound() {
	const m = useM();
	return (
		<NotFoundPanel
			kicker={m.signal_lost_kicker()}
			title={m.blog_not_found_title()}
			description={m.blog_not_found_body()}
			backTo="/blog"
			backLabel={m.blog_not_found_back()}
		/>
	);
}

export function ProjectNotFound() {
	const m = useM();
	return (
		<NotFoundPanel
			kicker={m.signal_lost_kicker()}
			title={m.project_not_found_title()}
			description={m.project_not_found_body()}
			backTo="/about/projects/github"
			backLabel={m.project_not_found_back()}
		/>
	);
}
