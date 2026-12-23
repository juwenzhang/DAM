import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import type { NotificationView } from "#/modules/notifications/contracts/notification";
import {
	getNotificationsFn,
	markAllNotificationsReadFn,
	markNotificationReadFn,
} from "#/modules/notifications/web/functions";

export function NotificationBell() {
	const m = useM();
	const { data: viewer } = useViewer();
	const signedIn = Boolean(viewer?.signedIn);
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);

	const { data } = useQuery({
		queryKey: ["notifications"],
		queryFn: () => getNotificationsFn(),
		enabled: signedIn,
		staleTime: 20_000,
		refetchInterval: 60_000,
		refetchOnWindowFocus: true,
	});

	if (!signedIn) return null;

	const items: NotificationView[] = data?.signedIn ? data.items : [];
	const unread = data?.signedIn ? (data.unread ?? 0) : 0;

	const refresh = () => {
		void queryClient.invalidateQueries({ queryKey: ["notifications"] });
	};

	const handleMarkAll = async () => {
		try {
			await markAllNotificationsReadFn();
			refresh();
		} catch {
			// ignore
		}
	};

	const handleOpenItem = async (item: NotificationView) => {
		if (!item.readAt) {
			await markNotificationReadFn({ data: { id: item.id } }).catch(() => {});
			refresh();
		}
		if (item.link) {
			setOpen(false);
			window.location.assign(item.link);
		}
	};

	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				className="relative"
				aria-label={m.notifications_title()}
				title={m.notifications_title()}
				onClick={() => setOpen(true)}
			>
				<Bell size={15} aria-hidden="true" />
				{unread > 0 && (
					<span className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-(--sakura) px-1 font-mono text-[0.55rem] font-bold text-white">
						{unread > 99 ? "99+" : unread}
					</span>
				)}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-h-[80vh] w-[min(94vw,30rem)] overflow-y-auto">
					<div className="flex flex-wrap items-center justify-between gap-2 pr-8">
						<div>
							<DialogTitle>{m.notifications_title()}</DialogTitle>
							<DialogDescription className="mt-1 font-mono text-[0.68rem]">
								{m.notifications_unread({ count: `${unread}` })}
							</DialogDescription>
						</div>
						{unread > 0 && (
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => void handleMarkAll()}
							>
								<CheckCheck size={13} aria-hidden="true" />
								{m.notifications_mark_all()}
							</Button>
						)}
					</div>
					{items.length === 0 ? (
						<p className="mt-4 text-sm text-(--ink-soft)">
							{m.notifications_empty()}
						</p>
					) : (
						<div className="mt-4 space-y-2">
							{items.map((item) => (
								<button
									key={item.id}
									type="button"
									onClick={() => void handleOpenItem(item)}
									className={cn(
										"block w-full rounded-xl border px-3 py-2.5 text-left transition-colors",
										item.readAt
											? "border-(--line) bg-(--chip-bg)/50 hover:bg-(--chip-bg)"
											: "border-(--sakura)/40 bg-(--sakura)/5 hover:bg-(--sakura)/10",
									)}
								>
									<p className="flex items-start justify-between gap-2 text-xs font-semibold text-(--ink)">
										<span>{item.title}</span>
										{!item.readAt && (
											<span className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-(--sakura)" />
										)}
									</p>
									<p className="mt-1 whitespace-pre-wrap text-[0.7rem] leading-5 text-(--ink-soft)">
										{item.body}
									</p>
									<p className="mt-1.5 font-mono text-[0.62rem] text-(--ink-soft)">
										{item.createdAt.slice(0, 16).replace("T", " ")} UTC
									</p>
								</button>
							))}
						</div>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
