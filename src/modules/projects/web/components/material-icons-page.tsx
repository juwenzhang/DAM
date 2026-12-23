import { Check, Code2, Copy, ExternalLink, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	MATERIAL_ICONS,
	type MaterialIconCategory,
} from "#/data/material-icons";
import { type Messages, useM } from "#/lib/locale";
import {
	materialIconsBaseUrl,
	materialIconUrl,
} from "#/modules/media/domain/imagekit-paths";

type CategoryFilter = "all" | MaterialIconCategory;

const PAGE_SIZE = 120;

function getCategoryOptions(m: Messages): ReadonlyArray<{
	value: CategoryFilter;
	label: string;
}> {
	return [
		{ value: "all", label: m.material_icons_category_all() },
		{ value: "file", label: m.material_icons_category_file() },
		{ value: "folder", label: m.material_icons_category_folder() },
		{ value: "light", label: m.material_icons_category_light() },
		{ value: "other", label: m.material_icons_category_other() },
	];
}

function iconUrl(name: string): string {
	return materialIconUrl(name);
}

function iconHtml(url: string, size = 24): string {
	return `<img src="${url}" width="${size}" height="${size}" alt="" />`;
}

async function writeClipboard(text: string): Promise<void> {
	if (navigator.clipboard?.writeText) {
		await navigator.clipboard.writeText(text);
		return;
	}

	const textarea = document.createElement("textarea");
	textarea.value = text;
	textarea.setAttribute("readonly", "");
	textarea.style.position = "fixed";
	textarea.style.opacity = "0";
	document.body.appendChild(textarea);
	textarea.select();
	const ok = document.execCommand("copy");
	document.body.removeChild(textarea);
	if (!ok) throw new Error("copy failed");
}

export function MaterialIconsPage() {
	const m = useM();
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState<CategoryFilter>("all");
	const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
	const [copiedKey, setCopiedKey] = useState<string | null>(null);
	const [copyError, setCopyError] = useState(false);
	const timerRef = useRef<number | null>(null);
	const categoryOptions = getCategoryOptions(m);

	useEffect(() => {
		return () => {
			if (timerRef.current !== null) window.clearTimeout(timerRef.current);
		};
	}, []);

	const copy = async (text: string, key: string) => {
		try {
			await writeClipboard(text);
			setCopyError(false);
			setCopiedKey(key);
			if (timerRef.current !== null) window.clearTimeout(timerRef.current);
			timerRef.current = window.setTimeout(() => setCopiedKey(null), 1600);
		} catch {
			setCopyError(true);
			setCopiedKey(null);
		}
	};

	const normalizedQuery = query.trim().toLowerCase();
	const filtered = MATERIAL_ICONS.filter((icon) => {
		const matchesCategory = category === "all" || icon.category === category;
		const matchesQuery =
			!normalizedQuery || icon.name.toLowerCase().includes(normalizedQuery);
		return matchesCategory && matchesQuery;
	});
	const visible = filtered.slice(0, visibleCount);
	const remaining = filtered.length - visible.length;

	const updateQuery = (value: string) => {
		setQuery(value);
		setVisibleCount(PAGE_SIZE);
	};

	const updateCategory = (value: CategoryFilter) => {
		setCategory(value);
		setVisibleCount(PAGE_SIZE);
	};

	const sampleHtml = iconHtml(iconUrl("typescript"));

	const copiedMessage = (() => {
		if (!copiedKey) return m.material_icons_copy_hint();
		if (copiedKey === "base")
			return m.material_icons_copied_url({
				url: materialIconsBaseUrl(),
			});
		if (copiedKey === "sample-html")
			return m.material_icons_copied_html({ html: sampleHtml });
		const separator = copiedKey.lastIndexOf(":");
		const name = copiedKey.slice(0, separator);
		const kind = copiedKey.slice(separator + 1);
		return kind === "html"
			? m.material_icons_copied_html({ html: iconHtml(iconUrl(name)) })
			: m.material_icons_copied_url({ url: iconUrl(name) });
	})();

	return (
		<div>
			<section
				aria-label={m.material_icons_guide_aria()}
				className="rise-in island-shell hud-corners mt-6 rounded-2xl p-5 md:p-6"
				style={{ animationDelay: "180ms" }}
			>
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div className="min-w-0">
						<h2 className="display-title text-xl font-bold text-(--ink)">
							Material Icons
						</h2>
						<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
							{m.material_icons_subtitle()}
						</p>
						<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
							{m.material_icons_description({
								count: `${MATERIAL_ICONS.length}`,
							})}
						</p>
					</div>
					<div className="w-full min-w-0 md:w-auto">
						<p className="font-mono text-[0.66rem] tracking-[0.1em] text-(--ink-soft) uppercase">
							{m.material_icons_url_prefix_label()}
						</p>
						<div className="mt-2 flex items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
							<code className="min-w-0 flex-1 font-mono text-[0.68rem] break-all text-(--sakura)">
								{materialIconsBaseUrl()}
							</code>
							<button
								type="button"
								onClick={() => copy(`${materialIconsBaseUrl()}`, "base")}
								aria-label={m.material_icons_copy_prefix_aria()}
								title={m.material_icons_copy_prefix_title()}
								className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-(--chip-line) px-2 py-1 font-mono text-[0.64rem] text-(--ink-soft) transition-colors hover:border-(--sakura) hover:text-(--sakura)"
							>
								{copiedKey === "base" ? (
									<Check size={12} aria-hidden="true" />
								) : (
									<Copy size={12} aria-hidden="true" />
								)}
								{copiedKey === "base" ? m.common_copied() : m.common_copy()}
							</button>
						</div>
					</div>
				</div>

				<div className="mt-4 flex flex-wrap items-center justify-between gap-2">
					<p className="font-mono text-[0.66rem] tracking-[0.1em] text-(--ink-soft) uppercase">
						{m.material_icons_html_example_label()}
					</p>
					<button
						type="button"
						onClick={() => copy(sampleHtml, "sample-html")}
						className="inline-flex items-center gap-1 rounded-lg border border-(--chip-line) px-2 py-1 font-mono text-[0.64rem] text-(--ink-soft) transition-colors hover:border-(--sakura) hover:text-(--sakura)"
					>
						{copiedKey === "sample-html" ? (
							<Check size={12} aria-hidden="true" />
						) : (
							<Code2 size={12} aria-hidden="true" />
						)}
						{copiedKey === "sample-html"
							? m.material_icons_copied_html_short()
							: m.material_icons_copy_html()}
					</button>
				</div>
				<pre className="mt-2 overflow-x-auto rounded-xl border border-(--line) bg-(--chip-bg) p-3 font-mono text-[0.66rem] leading-5 text-(--ink-soft)">
					{sampleHtml}
				</pre>

				<p
					aria-live="polite"
					className={`mt-2 font-mono text-[0.66rem] break-all ${copyError ? "text-rose-400" : "text-(--ink-soft)"}`}
				>
					{copyError ? m.material_icons_copy_error() : copiedMessage}
				</p>
			</section>

			<div
				className="rise-in mt-6 flex flex-col gap-4"
				style={{ animationDelay: "220ms" }}
			>
				<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
					<label className="island-shell group flex w-full items-center gap-2 rounded-full border border-(--line) px-4 py-2 transition-[border-color,box-shadow] focus-within:border-(--sakura) focus-within:ring-2 focus-within:ring-(--sakura)/35 md:max-w-sm">
						<Search
							size={14}
							aria-hidden="true"
							className="shrink-0 text-(--ink-soft) transition-colors group-focus-within:text-(--sakura)"
						/>
						<span className="sr-only">{m.material_icons_search_label()}</span>
						<input
							type="search"
							value={query}
							onChange={(event) => updateQuery(event.target.value)}
							placeholder={m.material_icons_search_placeholder()}
							className="search-input w-full bg-transparent font-mono text-xs text-(--ink) placeholder:text-(--ink-soft)"
						/>
					</label>

					<fieldset className="island-shell m-0 flex flex-wrap items-center gap-1 rounded-full p-1">
						<legend className="sr-only">
							{m.material_icons_filter_legend()}
						</legend>
						{categoryOptions.map((option) => {
							const active = category === option.value;
							return (
								<button
									key={option.value}
									type="button"
									onClick={() => updateCategory(option.value)}
									aria-pressed={active}
									className={`rounded-full border px-3 py-1.5 font-mono text-[0.68rem] transition-colors ${
										active
											? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
											: "border-transparent text-(--ink-soft) hover:text-(--ink)"
									}`}
								>
									{option.label}
								</button>
							);
						})}
					</fieldset>
				</div>

				<p className="font-mono text-[0.68rem] tracking-[0.12em] text-(--ink-soft) uppercase">
					{m.material_icons_found_count({ count: `${filtered.length}` })}
				</p>
			</div>

			{visible.length === 0 ? (
				<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
					<p className="display-title text-lg font-bold text-(--ink)">
						{m.material_icons_empty_title()}
					</p>
					<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
						{m.material_icons_empty_body()}
					</p>
				</div>
			) : (
				<ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
					{visible.map((icon) => {
						const url = iconUrl(icon.name);
						const html = iconHtml(url);
						const copiedUrl = copiedKey === `${icon.name}:url`;
						const copiedHtml = copiedKey === `${icon.name}:html`;
						return (
							<li key={icon.name} className="min-w-0">
								<div className="island-shell hud-corners group flex h-full flex-col items-center rounded-xl p-3 transition-colors hover:border-(--sakura)">
									<span className="flex h-14 w-14 items-center justify-center rounded-xl border border-(--line) bg-(--chip-bg) transition-colors group-hover:border-(--chip-line)">
										<img
											src={materialIconUrl(icon.name)}
											alt=""
											loading="lazy"
											decoding="async"
											width={36}
											height={36}
											className="h-9 w-9"
										/>
									</span>
									<span className="mt-2 w-full truncate text-center font-mono text-[0.66rem] text-(--ink-soft) transition-colors group-hover:text-(--ink)">
										{icon.name}
									</span>
									<div className="mt-2 flex w-full items-center justify-center gap-0.5">
										<button
											type="button"
											onClick={() => copy(url, `${icon.name}:url`)}
											title={m.material_icons_copy_link_title()}
											aria-label={m.material_icons_copy_link_aria({
												name: icon.name,
											})}
											className={`inline-flex items-center gap-0.5 rounded-md border px-1 py-1 font-mono text-[0.55rem] whitespace-nowrap transition-colors ${
												copiedUrl
													? "border-(--chip-line) text-(--sakura)"
													: "border-transparent text-(--ink-soft) hover:border-(--chip-line) hover:text-(--sakura)"
											}`}
										>
											{copiedUrl ? (
												<Check size={10} aria-hidden="true" />
											) : (
												<Copy size={10} aria-hidden="true" />
											)}
											{m.material_icons_link_label()}
										</button>
										<button
											type="button"
											onClick={() => copy(html, `${icon.name}:html`)}
											title={m.material_icons_copy_html_title()}
											aria-label={m.material_icons_copy_html_aria({
												name: icon.name,
											})}
											className={`inline-flex items-center gap-0.5 rounded-md border px-1 py-1 font-mono text-[0.55rem] whitespace-nowrap transition-colors ${
												copiedHtml
													? "border-(--chip-line) text-(--sakura)"
													: "border-transparent text-(--ink-soft) hover:border-(--chip-line) hover:text-(--sakura)"
											}`}
										>
											{copiedHtml ? (
												<Check size={10} aria-hidden="true" />
											) : (
												<Code2 size={10} aria-hidden="true" />
											)}
											HTML
										</button>
										<a
											href={url}
											target="_blank"
											rel="noopener noreferrer"
											aria-label={m.material_icons_open_svg_aria({
												name: icon.name,
											})}
											title={m.material_icons_open_svg_title()}
											className="inline-flex items-center gap-0.5 rounded-md border border-transparent px-1 py-1 font-mono text-[0.55rem] whitespace-nowrap text-(--ink-soft) no-underline transition-colors hover:border-(--chip-line) hover:text-(--sakura)"
										>
											SVG
											<ExternalLink size={10} aria-hidden="true" />
										</a>
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}

			{remaining > 0 && (
				<div className="mt-8 flex justify-center">
					<button
						type="button"
						onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
						className="inline-flex items-center gap-2 rounded-full border border-(--chip-line) bg-(--chip-bg) px-5 py-2 font-mono text-xs text-(--sakura) transition-colors hover:border-(--sakura)"
					>
						{m.material_icons_load_more({ remaining: `${remaining}` })}
					</button>
				</div>
			)}
		</div>
	);
}
