import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@rstest/playwright";
import sharp from "sharp";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const screenshotDir = join(rootDir, "tests", "e2e", "__screenshots__");
const actualDir = join(screenshotDir, "__actual__");
const diffDir = join(screenshotDir, "__diff__");

const UPDATE_SNAPSHOTS =
	process.env.UPDATE_SNAPSHOTS === "1" ||
	process.env.UPDATE_VISUAL_SNAPSHOTS === "1";

export interface VisualCompareOptions {
	/** 允许的差异像素比例，默认 1% */
	maxDiffPixelRatio?: number;
	/** 单像素通道差异阈值（0-1），低于阈值视为抗锯齿噪声 */
	pixelThreshold?: number;
	/** 是否整页截图，默认 false（只截当前视口） */
	fullPage?: boolean;
}

interface RawImage {
	data: Buffer;
	width: number;
	height: number;
	channels: number;
}

async function toRaw(buffer: Buffer): Promise<RawImage> {
	const { data, info } = await sharp(buffer)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return {
		data,
		width: info.width,
		height: info.height,
		channels: info.channels,
	};
}

function platformKey(): string {
	return process.platform;
}

function baselinePath(name: string): string {
	return join(screenshotDir, `${name}.${platformKey()}.png`);
}

function artifactPaths(name: string): {
	actual: string;
	diff: string;
} {
	const key = `${name}.${platformKey()}`;
	return {
		actual: join(actualDir, `${key}.actual.png`),
		diff: join(diffDir, `${key}.diff.png`),
	};
}

/**
 * 轻量视觉回归断言：
 * - 使用 Playwright 截图 + sharp 解码为 RGBA 原始像素进行逐像素比较
 * - 截图基线按平台区分（darwin / linux），CI 与本地各自维护
 * - 差异超限时写出 actual / diff 图片便于排查
 */
export async function expectVisualMatch(
	page: Page,
	name: string,
	options: VisualCompareOptions = {},
): Promise<void> {
	const maxDiffPixelRatio = options.maxDiffPixelRatio ?? 0.01;
	const pixelThreshold = options.pixelThreshold ?? 0.15;
	const fullPage = options.fullPage ?? false;

	// 隐藏滚动条，避免 macOS 覆盖式滚动条与 Linux 经典滚动条造成宽度差异
	await page.addStyleTag({
		content: `
			html { scrollbar-width: none !important; }
			html::-webkit-scrollbar { display: none !important; }
			*, *::before, *::after {
				animation-duration: 0s !important;
				animation-delay: 0s !important;
				transition-duration: 0s !important;
				transition-delay: 0s !important;
				caret-color: transparent !important;
			}
		`,
	});
	await page.waitForTimeout(100);

	const actualBuffer = await page.screenshot({
		type: "png",
		fullPage,
		animations: "disabled",
		caret: "hide",
		scale: "css",
	});
	const baselineFile = baselinePath(name);

	if (UPDATE_SNAPSHOTS) {
		await mkdir(dirname(baselineFile), { recursive: true });
		await writeFile(baselineFile, actualBuffer);
		return;
	}

	let baselineBuffer: Buffer;
	try {
		baselineBuffer = await readFile(baselineFile);
	} catch {
		const { actual } = artifactPaths(name);
		await mkdir(dirname(actual), { recursive: true });
		await writeFile(actual, actualBuffer);
		throw new Error(
			`缺少视觉基线：${baselineFile}\n` +
				`请先确认当前平台并执行 UPDATE_SNAPSHOTS=1 pnpm test:e2e 生成基线；实际截图已保存到 ${actual}`,
		);
	}

	const [baseline, actual] = await Promise.all([
		toRaw(baselineBuffer),
		toRaw(actualBuffer),
	]);

	if (
		baseline.width !== actual.width ||
		baseline.height !== actual.height ||
		baseline.channels !== actual.channels
	) {
		const { actual: actualFile, diff } = artifactPaths(name);
		await Promise.all([
			mkdir(dirname(actualFile), { recursive: true }),
			mkdir(dirname(diff), { recursive: true }),
		]);
		await writeFile(actualFile, actualBuffer);
		throw new Error(
			`视觉尺寸不一致（${name}）：baseline=${baseline.width}x${baseline.height} actual=${actual.width}x${actual.height}`,
		);
	}

	const totalPixels = baseline.width * baseline.height;
	const diffBuffer = Buffer.alloc(actual.data.length);
	let diffPixels = 0;
	const threshold = pixelThreshold * 255;

	for (let offset = 0; offset < baseline.data.length; offset += 4) {
		const rDiff = Math.abs(baseline.data[offset] - actual.data[offset]);
		const gDiff = Math.abs(baseline.data[offset + 1] - actual.data[offset + 1]);
		const bDiff = Math.abs(baseline.data[offset + 2] - actual.data[offset + 2]);
		const aDiff = Math.abs(baseline.data[offset + 3] - actual.data[offset + 3]);
		const changed =
			Math.max(rDiff, gDiff, bDiff, aDiff) > threshold ||
			rDiff + gDiff + bDiff + aDiff > threshold * 3;
		if (changed) {
			diffPixels += 1;
			diffBuffer[offset] = 255;
			diffBuffer[offset + 1] = 0;
			diffBuffer[offset + 2] = 80;
			diffBuffer[offset + 3] = 255;
		} else {
			// 未变化像素使用实际截图的灰度淡化版本，便于定位差异
			const gray = Math.round(
				(actual.data[offset] +
					actual.data[offset + 1] +
					actual.data[offset + 2]) /
					3,
			);
			diffBuffer[offset] = gray;
			diffBuffer[offset + 1] = gray;
			diffBuffer[offset + 2] = gray;
			diffBuffer[offset + 3] = 64;
		}
	}

	const diffRatio = diffPixels / totalPixels;
	if (diffRatio <= maxDiffPixelRatio) return;

	const { actual: actualFile, diff: diffFile } = artifactPaths(name);
	await Promise.all([
		mkdir(dirname(actualFile), { recursive: true }),
		mkdir(dirname(diffFile), { recursive: true }),
	]);
	await Promise.all([
		writeFile(actualFile, actualBuffer),
		sharp(diffBuffer, {
			raw: {
				width: actual.width,
				height: actual.height,
				channels: 4,
			},
		})
			.png()
			.toFile(diffFile),
	]);
	throw new Error(
		`视觉回归失败（${name}）：${diffPixels}/${totalPixels} 像素不同（${(diffRatio * 100).toFixed(2)}% > ${(maxDiffPixelRatio * 100).toFixed(2)}%）\n` +
			`baseline: ${baselineFile}\nactual: ${actualFile}\ndiff: ${diffFile}`,
	);
}
