export interface WebManifestIcon {
	src: string;
	sizes: string;
	type?: string;
	purpose?: "any" | "maskable" | "monochrome";
}

export interface WebManifestShortcut {
	name: string;
	short_name: string;
	url: string;
	icons: WebManifestIcon[];
}

export interface WebAppManifest {
	id: string;
	name: string;
	short_name: string;
	description: string;
	lang: string;
	dir: "ltr" | "rtl";
	start_url: string;
	scope: string;
	display: "standalone" | "minimal-ui" | "fullscreen";
	display_override: Array<"standalone" | "minimal-ui" | "fullscreen">;
	orientation: string;
	background_color: string;
	theme_color: string;
	categories: string[];
	icons: WebManifestIcon[];
	shortcuts: WebManifestShortcut[];
}

/**
 * Web App Manifest 唯一定义源：由 /manifest.webmanifest 路由以
 * application/manifest+json 返回，避免静态托管把 .webmanifest 当作二进制流。
 */
export const WEB_MANIFEST: WebAppManifest = {
	id: "/",
	name: "DAM — 个人开发枢纽",
	short_name: "DAM",
	description:
		"DAM 的个人数字枢纽：技术博客、开源作品集、工作与实习经历、照片墙与站内工具集（含在线简历编辑器）。",
	lang: "zh-CN",
	dir: "ltr",
	start_url: "/",
	scope: "/",
	display: "standalone",
	display_override: ["standalone", "minimal-ui"],
	orientation: "any",
	background_color: "#221819",
	theme_color: "#221819",
	categories: ["personal", "blog", "portfolio", "tools"],
	icons: [
		{
			src: "/icons/icon-192.png",
			sizes: "192x192",
			type: "image/png",
			purpose: "any",
		},
		{
			src: "/icons/icon-512.png",
			sizes: "512x512",
			type: "image/png",
			purpose: "any",
		},
		{
			src: "/icons/icon-512-maskable.png",
			sizes: "512x512",
			type: "image/png",
			purpose: "maskable",
		},
	],
	shortcuts: [
		{
			name: "博客",
			short_name: "博客",
			url: "/blog",
			icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
		},
		{
			name: "照片墙",
			short_name: "照片墙",
			url: "/about/photos",
			icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
		},
		{
			name: "经历",
			short_name: "经历",
			url: "/experience",
			icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
		},
		{
			name: "简历编辑器",
			short_name: "简历",
			url: "/tools/resume",
			icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
		},
	],
};
