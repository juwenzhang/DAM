export const PHOTO_LAYOUTS = ["auto", "square", "wide", "tall"] as const;
export type PhotoLayout = (typeof PHOTO_LAYOUTS)[number];

export const PHOTO_ACCENTS = [
	"sakura",
	"butter",
	"mint",
	"sky",
	"lilac",
] as const;
export type PhotoAccent = (typeof PHOTO_ACCENTS)[number];

export type PhotoSpan = "square" | "wide" | "tall";

export const PHOTO_SET_MAX_ITEMS = 9;

/** 照片墙展示模型：公开页与管理端共用，网址已在服务端拼好 */
export interface PhotoWallItemView {
	id: string;
	setId: string | null;
	imagePath: string;
	width: number;
	height: number;
	thumbUrl: string;
	largeUrl: string;
	title: string;
	titleEn: string;
	caption: string;
	captionEn: string;
	alt: string;
	altEn: string;
	takenAt: string;
	location: string;
	locationEn: string;
	tags: string[];
	layout: PhotoLayout;
	accent: PhotoAccent;
	span: PhotoSpan;
	pinned: boolean;
	visible: boolean;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}

/** 照片集展示模型：共享元数据 + 集合内照片列表 */
export interface PhotoSetView {
	id: string;
	title: string;
	titleEn: string;
	caption: string;
	captionEn: string;
	takenAt: string;
	location: string;
	locationEn: string;
	tags: string[];
	accent: PhotoAccent;
	pinned: boolean;
	visible: boolean;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}

export interface PhotoWallPhotoEntryView {
	kind: "photo";
	item: PhotoWallItemView;
}

export interface PhotoWallSetEntryView {
	kind: "set";
	set: PhotoSetView;
	items: PhotoWallItemView[];
}

export type PhotoWallEntryView =
	| PhotoWallPhotoEntryView
	| PhotoWallSetEntryView;

export const PHOTO_ACCENT_COLORS: Record<PhotoAccent, string> = {
	sakura: "#e8b4c4",
	butter: "#f0d28c",
	mint: "#a9d8c8",
	sky: "#a9c9e8",
	lilac: "#c9b8e8",
};

const MAX_PHOTO_TAGS = 8;
const MAX_PHOTO_TAG_LENGTH = 24;

export function normalizePhotoTags(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const tags: string[] = [];
	for (const item of value) {
		if (typeof item !== "string") continue;
		const tag = item.trim().slice(0, MAX_PHOTO_TAG_LENGTH).trim();
		if (!tag) continue;
		const key = tag.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		tags.push(tag);
		if (tags.length >= MAX_PHOTO_TAGS) break;
	}
	return tags;
}

/** UI 输入框（逗号 / 换行分隔）→ 标准化标签数组 */
export function splitPhotoTags(text: string): string[] {
	return normalizePhotoTags(text.split(/[,，\n]/));
}

export function normalizePhotoLayout(value: unknown): PhotoLayout {
	return typeof value === "string" &&
		(PHOTO_LAYOUTS as readonly string[]).includes(value)
		? (value as PhotoLayout)
		: "auto";
}

export function normalizePhotoAccent(value: unknown): PhotoAccent {
	return typeof value === "string" &&
		(PHOTO_ACCENTS as readonly string[]).includes(value)
		? (value as PhotoAccent)
		: "sakura";
}

/** 根据图片比例与手动布局偏好，决定拼贴网格中占用的形状 */
export function resolvePhotoSpan(
	width: number,
	height: number,
	layout: PhotoLayout,
): PhotoSpan {
	if (layout === "square" || layout === "wide" || layout === "tall") {
		return layout;
	}
	if (width <= 0 || height <= 0) return "square";
	const ratio = width / height;
	if (ratio >= 1.3) return "wide";
	if (ratio <= 0.78) return "tall";
	return "square";
}

/** 稳定哈希：同一张照片在 SSR / CSR 下保持相同倾斜角与错位 */
function stablePhotoHash(id: string): number {
	let hash = 2166136261;
	for (let index = 0; index < id.length; index += 1) {
		hash ^= id.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return Math.abs(hash);
}

export function photoTiltDegrees(id: string): number {
	const ratio = (stablePhotoHash(id) % 1000) / 1000;
	return Math.round((-2.6 + ratio * 5.2) * 100) / 100;
}

export function photoOffsetPx(id: string): number {
	const ratio = (stablePhotoHash(`${id}:offset`) % 1000) / 1000;
	return Math.round((-5 + ratio * 10) * 10) / 10;
}

const TAKEN_AT_PATTERN = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;

export function isValidPhotoTakenAt(value: string): boolean {
	return value === "" || TAKEN_AT_PATTERN.test(value);
}

export function normalizePhotoTakenAt(value: unknown): string {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	return TAKEN_AT_PATTERN.test(trimmed) ? trimmed : "";
}

export function photoYear(takenAt: string): string {
	return /^\d{4}/.test(takenAt) ? takenAt.slice(0, 4) : "";
}

export function photoLocalizedText(
	locale: string,
	zh: string,
	en: string,
): string {
	return locale === "en" ? en || zh : zh || en;
}
