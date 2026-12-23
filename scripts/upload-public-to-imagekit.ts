import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));

const { uploadToImageKit } = await import(
	"../src/modules/media/infrastructure/imagekit.server"
);

interface UploadJob {
	source: string;
	folder: string;
	fileName: string;
	tags: string[];
	customMetadata: Record<string, string>;
}

const root = process.cwd();
const publicDir = path.join(root, "public");


async function buildJobs(): Promise<UploadJob[]> {
	const jobs: UploadJob[] = [];
	const pushFile = (
		relativePublicPath: string,
		folder: string,
		fileName: string,
		tags: string[],
		customMetadata: Record<string, string>,
	) => {
		jobs.push({
			source: path.join(publicDir, relativePublicPath),
			folder,
			fileName,
			tags,
			customMetadata,
		});
	};

	pushFile("avatar.webp", "/dam-site", "avatar.webp", ["site", "avatar"], {
		category: "site",
		title: "avatar",
	});
	pushFile("og.webp", "/dam-site", "og.webp", ["site", "og"], {
		category: "site",
		title: "og",
	});

	for (const name of ["bg.webp", "bg1.webp", "bg2.webp"]) {
		pushFile(name, "/dam-site/bg", name, ["site", "background"], {
			category: "site",
			title: name,
		});
	}

	for (const name of await readdir(path.join(publicDir, "icons"))) {
		if (!name.endsWith(".svg")) continue;
		pushFile(`icons/${name}`, "/dam-site/icons", name, ["site", "icon"], {
			category: "site",
			title: name.replace(/\.svg$/, ""),
		});
	}

	for (const name of await readdir(path.join(publicDir, "company-logos"))) {
		if (!name.endsWith(".svg")) continue;
		const company = name.replace(/\.svg$/, "");
		pushFile(
			`company-logos/${name}`,
			"/dam-experience-logos",
			name,
			["logo", company],
			{ category: "logo", company, title: company },
		);
	}

	for (const name of await readdir(path.join(publicDir, "blog-covers"))) {
		if (!name.endsWith(".webp")) continue;
		pushFile(
			`blog-covers/${name}`,
			"/dam-blog-covers/legacy",
			name,
			["cover", "legacy"],
			{ category: "cover", title: name.replace(/\.webp$/, "") },
		);
	}

	return jobs;
}

async function buildMaterialIconJobs(): Promise<UploadJob[]> {
	const dir = path.join(publicDir, "material-icons");
	const jobs: UploadJob[] = [];
	for (const name of await readdir(dir)) {
		if (!name.endsWith(".svg")) continue;
		jobs.push({
			source: path.join(dir, name),
			folder: "/dam-projects/material-icons",
			fileName: name,
			tags: ["project", "material-icons"],
			customMetadata: {
				category: "project",
				projectId: "material-icons",
				title: name.replace(/\.svg$/, ""),
			},
		});
	}
	return jobs;
}

async function run(jobs: UploadJob[], concurrency: number) {
	let done = 0;
	let failed = 0;
	const queue = [...jobs];
	const failures: string[] = [];

	async function worker() {
		while (queue.length > 0) {
			const job = queue.shift();
			if (!job) return;
			try {
				const file = await readFile(job.source);
				await uploadToImageKit({
					file,
					fileName: job.fileName,
					folder: job.folder,
					tags: job.tags,
					customMetadata: job.customMetadata,
				});
				done += 1;
			} catch (error) {
				failed += 1;
				failures.push(
					`${job.source}: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
			if ((done + failed) % 100 === 0) {
				console.log(`progress ${done + failed}/${jobs.length}`);
			}
		}
	}

	await Promise.all(
		Array.from({ length: Math.min(concurrency, jobs.length) }, worker),
	);

	console.log(`done=${done} failed=${failed}`);
	for (const failure of failures.slice(0, 20)) console.log("FAIL", failure);
	if (failures.length > 20) {
		console.log(`... and ${failures.length - 20} more failures`);
	}
	if (failed > 0) process.exitCode = 1;
}

const includeMaterialIcons = process.argv.includes("--material-icons");
const jobs = await buildJobs();
if (includeMaterialIcons) {
	jobs.push(...(await buildMaterialIconJobs()));
}
console.log(`uploading ${jobs.length} files to ImageKit...`);
await run(jobs, 6);
process.exit(process.exitCode ?? 0);
