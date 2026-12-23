import type { EChartsOption } from "echarts";
import { useEffect, useRef, useState } from "react";
import { useM } from "#/lib/locale";
import type { ActivityPoint } from "#/modules/github/web/functions";

/** 仓库全历史提交活动：ECharts 折线图（按月） */
export function ActivityChart({ points }: { points: ActivityPoint[] }) {
	const m = useM();
	const containerRef = useRef<HTMLDivElement | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (points.length === 0) return;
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

				const chartInstance = echarts.init(el);
				chart = chartInstance;

				const option: EChartsOption = {
					backgroundColor: "transparent",
					grid: { left: 6, right: 14, top: 16, bottom: 6, containLabel: true },
					tooltip: {
						trigger: "axis",
						backgroundColor: "rgba(20,16,28,0.92)",
						borderColor: sakura,
						textStyle: { color: "#f3e7e3", fontSize: 12 },
						valueFormatter: (value) =>
							m.projects_activity_commits_tooltip({ count: `${value}` }),
					},
					xAxis: {
						type: "category",
						data: points.map((point) => point.month),
						axisLine: { lineStyle: { color: inkSoft, opacity: 0.4 } },
						axisTick: { show: false },
						axisLabel: {
							color: inkSoft,
							fontSize: 10,
							fontFamily: "monospace",
						},
					},
					yAxis: {
						type: "value",
						minInterval: 1,
						splitLine: { lineStyle: { color: inkSoft, opacity: 0.12 } },
						axisLabel: {
							color: inkSoft,
							fontSize: 10,
							fontFamily: "monospace",
						},
					},
					series: [
						{
							name: "commits",
							type: "line",
							smooth: true,
							symbol: "circle",
							symbolSize: 5,
							data: points.map((point) => point.count),
							lineStyle: { width: 2, color: sakura },
							itemStyle: { color: sakura },
							areaStyle: { color: sakura, opacity: 0.12 },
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
	}, [points, m]);

	if (points.length === 0) {
		return (
			<p className="font-mono text-xs text-(--ink-soft)">
				{m.projects_activity_empty()}
			</p>
		);
	}

	if (failed) {
		return (
			<p className="font-mono text-xs text-(--ink-soft)">
				{m.projects_activity_failed()}
			</p>
		);
	}

	return (
		<div className="overflow-hidden">
			<div ref={containerRef} className="h-56 w-full" />
		</div>
	);
}
