import { MATERIAL_ICON_MAP } from "#/data/material-icon-map";
import { cn } from "#/lib/utils";
import { materialIconUrl } from "#/modules/media/domain/imagekit-paths";

/** 根据文件名 / 文件夹名解析 Material Icon Theme 图标名 */
function resolveIconName(name: string, isDir: boolean): string {
	const map = MATERIAL_ICON_MAP;
	const lower = name.toLowerCase();

	if (isDir) {
		return (
			map.folderNames[lower] ?? map.folderNames[name] ?? map.folder ?? "folder"
		);
	}

	const exact = map.fileNames[name] ?? map.fileNames[lower];
	if (exact) return exact;

	const parts = lower.split(".");
	for (let i = 1; i < parts.length; i++) {
		const ext = parts.slice(i).join(".");
		const hit = map.fileExtensions[ext];
		if (hit) return hit;
	}

	return map.file ?? "file";
}

/** Material Icon Theme 文件 / 目录图标 */
export function FileIcon({
	name,
	isDir,
	className,
}: {
	name: string;
	isDir: boolean;
	className?: string;
}) {
	const icon = resolveIconName(name, isDir);

	return (
		<img
			src={materialIconUrl(icon)}
			alt=""
			loading="lazy"
			aria-hidden="true"
			className={cn("h-4 w-4 shrink-0", className)}
		/>
	);
}
