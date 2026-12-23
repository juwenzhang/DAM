import type { EChartsOption } from "echarts";
import { useEffect, useRef, useState } from "react";
import { useM } from "#/lib/locale";
import type { LanguageStat } from "#/modules/github/web/functions";

const MAX_BARS = 10;

function parseHexHsl(hex: string): { h: number; s: number; l: number } {
	let value = hex.trim();
	if (value.startsWith("#")) value = value.slice(1);
	if (value.length === 3) {
		value = value
			.split("")
			.map((c) => c + c)
			.join("");
	}
	if (value.length !== 6) return { h: 340, s: 60, l: 70 };
	const num = Number.parseInt(value, 16);
	if (Number.isNaN(num)) return { h: 340, s: 60, l: 70 };
	const r = ((num >> 16) & 255) / 255;
	const g = ((num >> 8) & 255) / 255;
	const b = (num & 255) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	let h = 0;
	let s = 0;
	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
		else if (max === g) h = (b - r) / d + 2;
		else h = (r - g) / d + 4;
		h *= 60;
	}
	return { h, s: s * 100, l: l * 100 };
}

function hashString(str: string): number {
	let hash = 2166136261;
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}

/**
 * 基于主题色派生随机颜色：围绕主题色相 ±48° 随机偏移 + 饱和度/明度微调，
 * 用语言名做哈希种子，保证任意数量语言都有稳定且与主题色协调的颜色。
 */
function themeColorFor(
	language: string,
	index: number,
	baseHex: string,
): string {
	const base = parseHexHsl(baseHex);
	const hash = hashString(`${language}#${index}`);
	const hueOffset = (hash % 97) - 48;
	const satShift = ((hash >> 8) % 17) - 8;
	const lightShift = ((hash >> 16) % 21) - 10;
	const hue = (base.h + hueOffset + 360) % 360;
	const sat = Math.max(42, Math.min(88, base.s + satShift));
	const light = Math.max(50, Math.min(80, base.l + lightShift));
	return `hsl(${Math.round(hue)} ${Math.round(sat)}% ${Math.round(light)}%)`;
}

function formatBytes(bytes: number): string {
	if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${bytes} B`;
}

/** 全部仓库语言使用占比：ECharts 竖向柱状图（每根柱子不同颜色） */
export function LanguageChart({ stats }: { stats: LanguageStat[] }) {
	const m = useM();
	const containerRef = useRef<HTMLDivElement | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (stats.length === 0) return;
		const el = containerRef.current;
		if (!el) return;

		let disposed = false;
		let chart: { dispose: () => void; resize: () => void } | null = null;
		let observer: ResizeObserver | null = null;

		const render = async () => {
			try {
				const echarts = await import("echarts");
				if (disposed) return;

				const style = getComputedStyle(document.documentElement);
				const sakura = style.getPropertyValue("--sakura").trim() || "#e8b4c4";
				const inkSoft =
					style.getPropertyValue("--ink-soft").trim() || "#c9aeac";

				const top = stats.slice(0, MAX_BARS);
				const rest = stats.slice(MAX_BARS);
				const bars = [...top];
				if (rest.length > 0) {
					bars.push({
						language: m.projects_language_other(),
						bytes: rest.reduce((sum, item) => sum + item.bytes, 0),
						percentage: rest.reduce((sum, item) => sum + item.percentage, 0),
					});
				}

				const chartInstance = echarts.init(el);
				chart = chartInstance;

				const option: EChartsOption = {
					backgroundColor: "transparent",
					grid: { left: 8, right: 12, top: 26, bottom: 8, containLabel: true },
					tooltip: {
						trigger: "axis",
						axisPointer: { type: "shadow" },
						backgroundColor: "rgba(20,16,28,0.92)",
						borderColor: sakura,
						textStyle: { color: "#f3e7e3", fontSize: 12 },
						formatter: (params) => {
							const item = Array.isArray(params) ? params[0] : params;
							if (!item) return "";
							const index = item.dataIndex ?? 0;
							const bar = bars[index];
							if (!bar) return "";
							return `${bar.language}<br/>${bar.percentage.toFixed(1)}% · ${formatBytes(bar.bytes)}`;
						},
					},
					xAxis: {
						type: "category",
						data: bars.map((item) => item.language),
						axisLine: { lineStyle: { color: inkSoft, opacity: 0.4 } },
						axisTick: { show: false },
						axisLabel: {
							color: inkSoft,
							fontSize: 10,
							fontFamily: "monospace",
							interval: 0,
							rotate: 35,
						},
					},
					yAxis: {
						type: "value",
						max: 100,
						splitLine: { lineStyle: { color: inkSoft, opacity: 0.12 } },
						axisLabel: {
							color: inkSoft,
							fontSize: 10,
							fontFamily: "monospace",
							formatter: "{value}%",
						},
					},
					series: [
						{
							name: "language",
							type: "bar",
							barMaxWidth: 34,
							data: bars.map((item) => Number(item.percentage.toFixed(2))),
							itemStyle: {
								borderRadius: [5, 5, 0, 0],
								color: (params) =>
									themeColorFor(
										bars[params.dataIndex]?.language ??
											String(params.dataIndex),
										params.dataIndex,
										sakura,
									),
							},
							label: {
								show: true,
								position: "top",
								fontSize: 10,
								fontFamily: "monospace",
								color: inkSoft,
								formatter: (params) => `${Number(params.value).toFixed(1)}%`,
							},
						},
					],
				};

				chartInstance.setOption(option);

				observer = new ResizeObserver(() => chartInstance.resize());
				observer.observe(el);
			} catch {
				setFailed(true);
			}
		};

		render();

		return () => {
			disposed = true;
			observer?.disconnect();
			chart?.dispose();
		};
	}, [stats, m]);

	if (stats.length === 0) {
		return (
			<p className="font-mono text-xs text-(--ink-soft)">
				{m.projects_language_empty()}
			</p>
		);
	}

	if (failed) {
		return (
			<p className="font-mono text-xs text-(--ink-soft)">
				{m.projects_language_failed()}
			</p>
		);
	}

	return (
		<div className="overflow-hidden">
			<div ref={containerRef} className="h-72 w-full" />
		</div>
	);
}
