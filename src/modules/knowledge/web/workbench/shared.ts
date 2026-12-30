export const wbInputClass =
	"w-full rounded-lg border border-(--chip-line) bg-(--surface) px-3 py-2 text-sm text-(--ink) outline-none placeholder:text-(--ink-soft)/60 focus:border-(--sakura)/60";

export const wbPrimaryButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--sakura)/15 px-3 py-2 text-xs font-medium text-(--ink) transition hover:bg-(--sakura)/25 disabled:cursor-not-allowed disabled:opacity-50";

export const wbGhostButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--ink-soft) transition hover:text-(--ink) disabled:cursor-not-allowed disabled:opacity-50";

export const wbDangerButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--sakura-deep) transition hover:border-(--sakura)/50 disabled:cursor-not-allowed disabled:opacity-50";

export const wbCardClass =
	"rounded-xl border border-(--chip-line) bg-(--surface)";

export function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}
