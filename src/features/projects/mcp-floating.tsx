import { Bot } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "#/components/ui/badge";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { cn } from "#/lib/utils";
import { DatabaseMcpPanel } from "./database-mcp-panel";
import { GithubMcpPanel } from "./github-mcp-panel";

const FAB_POSITION_KEY = "dam-mcp-fab-pos";

/** Projects 页悬浮 MCP 入口：可拖动悬浮机器人，点击弹出 Dialog（顶部 Tab 切换 MCP 类型组） */
export function McpFloating() {
	const [open, setOpen] = useState(false);
	const [tab, setTab] = useState<"github" | "database">("github");

	// ── 悬浮按钮拖拽逻辑 ──
	const buttonRef = useRef<HTMLButtonElement | null>(null);
	const dragRef = useRef<{
		pointerId: number;
		startX: number;
		startY: number;
		originX: number;
		originY: number;
		lastX: number;
		lastY: number;
		moved: boolean;
	} | null>(null);
	const suppressClickRef = useRef(false);
	const [position, setPosition] = useState<{ x: number; y: number } | null>(
		null,
	);
	const [dragging, setDragging] = useState(false);

	useEffect(() => {
		try {
			const saved = localStorage.getItem(FAB_POSITION_KEY);
			if (!saved) return;
			const parsed = JSON.parse(saved) as { x?: unknown; y?: unknown };
			if (typeof parsed.x === "number" && typeof parsed.y === "number") {
				const maxX = window.innerWidth - 48;
				const maxY = window.innerHeight - 48;
				setPosition({
					x: Math.max(8, Math.min(parsed.x, Math.max(8, maxX))),
					y: Math.max(8, Math.min(parsed.y, Math.max(8, maxY))),
				});
			}
		} catch {
			// 忽略损坏的本地存储
		}
	}, []);

	const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		const el = buttonRef.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		dragRef.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			originX: rect.left,
			originY: rect.top,
			lastX: rect.left,
			lastY: rect.top,
			moved: false,
		};
		el.setPointerCapture(event.pointerId);
		setDragging(true);
	};

	const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== event.pointerId) return;
		const dx = event.clientX - drag.startX;
		const dy = event.clientY - drag.startY;
		if (!drag.moved && Math.hypot(dx, dy) > 4) {
			drag.moved = true;
		}
		if (!drag.moved) return;
		const el = buttonRef.current;
		const width = el?.offsetWidth ?? 40;
		const height = el?.offsetHeight ?? 40;
		const maxX = window.innerWidth - width - 8;
		const maxY = window.innerHeight - height - 8;
		const x = Math.max(8, Math.min(drag.originX + dx, maxX));
		const y = Math.max(8, Math.min(drag.originY + dy, maxY));
		drag.lastX = x;
		drag.lastY = y;
		setPosition({ x, y });
	};

	const onPointerEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.moved) {
			suppressClickRef.current = true;
			window.setTimeout(() => {
				suppressClickRef.current = false;
			}, 0);
			try {
				localStorage.setItem(
					FAB_POSITION_KEY,
					JSON.stringify({
						x: Math.round(drag.lastX),
						y: Math.round(drag.lastY),
					}),
				);
			} catch {
				// 忽略本地存储不可用
			}
		}
		dragRef.current = null;
		setDragging(false);
	};

	const onFabClick = () => {
		if (suppressClickRef.current) return;
		setOpen(true);
	};

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				onClick={onFabClick}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerEnd}
				onPointerCancel={onPointerEnd}
				aria-label="打开 MCP Playground（可拖动）"
				title="MCP Playground — 可拖动，点击体验 GitHub MCP 工具"
				style={{
					...(position
						? {
								left: position.x,
								top: position.y,
								right: "auto",
								bottom: "auto",
							}
						: {}),
					transition: dragging ? "none" : undefined,
				}}
				className={cn(
					"mcp-fab island-shell fixed z-40 inline-flex h-10 w-10 touch-none items-center justify-center rounded-full text-(--sakura) select-none",
					position ? "cursor-grab" : "right-4 bottom-28 cursor-grab",
					dragging && "cursor-grabbing scale-105",
				)}
			>
				<Bot size={18} aria-hidden="true" />
			</button>

			<Dialog
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
				}}
			>
				<DialogContent className="max-h-[85vh] w-[min(94vw,760px)] overflow-y-auto">
					<div className="flex flex-wrap items-center gap-3 pr-8">
						<DialogTitle className="display-title text-xl font-bold text-(--ink)">
							MCP Playground
						</DialogTitle>
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.14em] text-(--sakura) uppercase"
						>
							LIVE
						</Badge>
					</div>
					<DialogDescription className="mt-2 text-sm leading-7 text-(--ink-soft)">
						选择下方 MCP 类型组：GitHub（本站托管的 HTTP MCP
						端点，可实时试玩）或 Database（远程连接模式，支持 Redis / PostgreSQL
						/ MySQL 的配置与工具清单）。
					</DialogDescription>

					{/* 顶部 Tab 栏：切换 MCP 类型组 */}
					<div
						role="tablist"
						aria-label="MCP 类型组"
						className="island-shell mt-4 inline-flex items-center gap-1 rounded-full p-1"
					>
						{(
							[
								{ key: "github", label: "GitHub" },
								{ key: "database", label: "Database" },
							] as const
						).map((item) => (
							<button
								key={item.key}
								type="button"
								role="tab"
								aria-selected={tab === item.key}
								onClick={() => setTab(item.key)}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 font-mono text-xs transition-colors",
									tab === item.key
										? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
										: "border-transparent text-(--ink-soft) hover:text-(--ink)",
								)}
							>
								{item.label}
							</button>
						))}
					</div>

					<div className="mt-5">
						{tab === "github" ? <GithubMcpPanel /> : <DatabaseMcpPanel />}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
