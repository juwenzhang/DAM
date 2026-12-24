import { Loader2, Search, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { CollaboratorPanelView } from "#/modules/blog/application/collaborator.service.server";
import {
	getCollaboratorPanelFn,
	inviteCollaboratorFn,
} from "#/modules/blog/web/functions/collaboration.functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3.5 py-2 text-xs text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

export interface AdminCollaboratorDialogProps {
	slug: string;
	title: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

/** 站点管理列表里的文章协作者邀请弹窗（站长 / 作者可用） */
export function AdminCollaboratorDialog({
	slug,
	title,
	open,
	onOpenChange,
}: AdminCollaboratorDialogProps) {
	const m = useM();
	const [panel, setPanel] = useState<CollaboratorPanelView | null>(null);
	const [loading, setLoading] = useState(false);
	const [query, setQuery] = useState("");
	const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		if (!open || !slug) return;
		let cancelled = false;
		setPanel(null);
		setQuery("");
		setError(null);
		setNotice(null);
		setLoading(true);
		void getCollaboratorPanelFn({ data: slug })
			.then((result) => {
				if (!cancelled) setPanel(result);
			})
			.catch((cause) => {
				if (!cancelled) {
					setError(cause instanceof Error ? cause.message : m.editor_error());
				}
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [open, slug, m]);

	const filteredCandidates = useMemo(() => {
		if (!panel) return [];
		const keyword = query.trim().toLowerCase();
		if (!keyword) return panel.candidates;
		return panel.candidates.filter(
			(candidate) =>
				candidate.name.toLowerCase().includes(keyword) ||
				candidate.githubLogin.toLowerCase().includes(keyword),
		);
	}, [panel, query]);

	async function handleInvite(userId: string) {
		if (!slug || invitingUserId) return;
		setInvitingUserId(userId);
		setError(null);
		setNotice(null);
		try {
			const result = await inviteCollaboratorFn({
				data: { slug, userId },
			});
			setNotice(
				result.alreadyCollaborator
					? m.editor_collab_exists()
					: m.editor_collab_invited(),
			);
			setPanel((current) => {
				if (!current) return current;
				const candidate = current.candidates.find((item) => item.id === userId);
				if (!candidate) return current;
				return {
					...current,
					candidates: current.candidates.filter((item) => item.id !== userId),
					collaborators: [
						...current.collaborators,
						{ ...candidate, role: "collaborator" as const },
					],
				};
			});
		} catch (inviteError) {
			setError(
				inviteError instanceof Error ? inviteError.message : m.editor_error(),
			);
		} finally {
			setInvitingUserId(null);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto">
				<div className="flex items-center gap-2 pr-8">
					<Users size={16} className="text-(--sakura)" aria-hidden="true" />
					<DialogTitle>{m.editor_collab_dialog_title()}</DialogTitle>
				</div>
				<DialogDescription className="mt-1.5 leading-6">
					{m.editor_collab_dialog_desc({ title: title || slug })}
				</DialogDescription>

				{error && (
					<div className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
						{error}
					</div>
				)}
				{notice && (
					<div className="mt-4 rounded-xl border border-(--line-strong) bg-(--chip-bg) px-3 py-2 text-xs text-(--sakura)">
						{notice}
					</div>
				)}

				{loading ? (
					<div className="mt-5 flex items-center gap-2 text-xs text-(--ink-soft)">
						<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						{m.editor_collab_loading()}
					</div>
				) : panel ? (
					<div className="mt-5 space-y-5">
						{panel.collaborators.length > 0 && (
							<div>
								<p className="island-kicker mb-2">{m.editor_collab_member()}</p>
								<ul className="space-y-2">
									{panel.collaborators.map((member) => (
										<li key={member.id} className="flex items-center gap-2.5">
											{member.avatarUrl ? (
												<img
													src={member.avatarUrl}
													alt=""
													className="h-7 w-7 rounded-full object-cover"
													loading="lazy"
												/>
											) : (
												<span className="flex h-7 w-7 items-center justify-center rounded-full bg-(--chip-bg) text-[0.65rem] text-(--ink-soft)">
													{member.name.slice(0, 1).toUpperCase()}
												</span>
											)}
											<span className="min-w-0 flex-1">
												<span className="block truncate text-xs text-(--ink)">
													{member.name}
												</span>
												<span className="block truncate font-mono text-[0.62rem] text-(--ink-soft)">
													@{member.githubLogin}
												</span>
											</span>
											<Badge
												variant="outline"
												className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
											>
												{member.role === "author"
													? m.editor_collab_author()
													: m.editor_collab_member()}
											</Badge>
										</li>
									))}
								</ul>
							</div>
						)}

						{panel.canInvite ? (
							<div>
								<p className="island-kicker mb-2">{m.editor_collab_title()}</p>
								<div className="relative">
									<Search
										size={13}
										className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--ink-soft)"
										aria-hidden="true"
									/>
									<input
										value={query}
										onChange={(event) => setQuery(event.target.value)}
										placeholder={m.editor_collab_search()}
										aria-label={m.editor_collab_search()}
										className={cn(inputClass, "pl-8")}
									/>
								</div>
								{filteredCandidates.length === 0 ? (
									<p className="mt-3 text-xs text-(--ink-soft)">
										{m.editor_collab_empty()}
									</p>
								) : (
									<ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
										{filteredCandidates.map((candidate) => (
											<li
												key={candidate.id}
												className="flex items-center gap-2.5 rounded-lg px-1.5 py-1"
											>
												{candidate.avatarUrl ? (
													<img
														src={candidate.avatarUrl}
														alt=""
														className="h-7 w-7 rounded-full object-cover"
														loading="lazy"
													/>
												) : (
													<span className="flex h-7 w-7 items-center justify-center rounded-full bg-(--chip-bg) text-[0.65rem] text-(--ink-soft)">
														{candidate.name.slice(0, 1).toUpperCase()}
													</span>
												)}
												<span className="min-w-0 flex-1">
													<span className="block truncate text-xs text-(--ink)">
														{candidate.name}
													</span>
													<span className="block truncate font-mono text-[0.62rem] text-(--ink-soft)">
														@{candidate.githubLogin}
													</span>
												</span>
												<Button
													type="button"
													variant="outline"
													size="sm"
													className="h-7 px-2 text-[0.68rem]"
													disabled={invitingUserId !== null}
													onClick={() => void handleInvite(candidate.id)}
												>
													{invitingUserId === candidate.id ? (
														<Loader2
															size={12}
															className="animate-spin"
															aria-hidden="true"
														/>
													) : (
														<UserPlus size={12} aria-hidden="true" />
													)}
													{invitingUserId === candidate.id
														? m.editor_collab_inviting()
														: m.editor_collab_invite()}
												</Button>
											</li>
										))}
									</ul>
								)}
							</div>
						) : (
							<p className="text-xs text-(--ink-soft)">
								{m.editor_collab_hint()}
							</p>
						)}
					</div>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
