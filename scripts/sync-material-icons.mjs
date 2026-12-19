// 同步 Material Icon Theme 图标到 public/material-icons/ 并生成精简映射 + 图标清单
// 用法：node scripts/sync-material-icons.mjs
import {
	cpSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const SRC_DIR = "node_modules/material-icon-theme/icons";
const SRC_MAP = "node_modules/material-icon-theme/dist/material-icons.json";
const OUT_DIR = "public/material-icons";
const OUT_MAP = "src/data/material-icon-map.ts";
const OUT_LIST = "src/data/material-icons.ts";

const raw = JSON.parse(readFileSync(SRC_MAP, "utf-8"));

// 只保留目录/文件列表渲染需要的部分
const map = {
	file: raw.file ?? "file",
	folder: raw.folder ?? "folder",
	fileNames: raw.fileNames ?? {},
	fileExtensions: raw.fileExtensions ?? {},
	folderNames: raw.folderNames ?? {},
};

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });
cpSync(SRC_DIR, OUT_DIR, { recursive: true });

mkdirSync(dirname(OUT_MAP), { recursive: true });
writeFileSync(
	OUT_MAP,
	`// 由 scripts/sync-material-icons.mjs 自动生成，请勿手动修改\nexport const MATERIAL_ICON_MAP: {\n\tfile: string;\n\tfolder: string;\n\tfileNames: Record<string, string>;\n\tfileExtensions: Record<string, string>;\n\tfolderNames: Record<string, string>;\n} = ${JSON.stringify(map)};\n`,
	"utf-8",
);

// 生成图标浏览页使用的清单（按文件名排序）
const folderSet = new Set([map.folder, ...Object.values(map.folderNames)]);
const fileSet = new Set([
	map.file,
	...Object.values(map.fileNames),
	...Object.values(map.fileExtensions),
]);

const icons = readdirSync(SRC_DIR)
	.filter((file) => file.endsWith(".svg"))
	.map((file) => file.slice(0, -4))
	.sort((a, b) => a.localeCompare(b))
	.map((name) => {
		let category = "other";
		if (name.endsWith("_light")) category = "light";
		else if (folderSet.has(name)) category = "folder";
		else if (fileSet.has(name)) category = "file";
		return { name, category };
	});

writeFileSync(
	OUT_LIST,
	`// 由 scripts/sync-material-icons.mjs 自动生成，请勿手动修改\nexport type MaterialIconCategory = "file" | "folder" | "light" | "other";\nexport interface MaterialIconItem {\n\tname: string;\n\tcategory: MaterialIconCategory;\n}\n\nexport const MATERIAL_ICONS: MaterialIconItem[] = ${JSON.stringify(icons)};\n`,
	"utf-8",
);

console.log(
	`synced material icons -> ${OUT_DIR} (${Object.keys(map.folderNames).length} folder mappings, ${icons.length} icons)`,
);
