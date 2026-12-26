import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const viteBin = join(rootDir, "node_modules", "vite", "bin", "vite.js");
const outputDir = join(rootDir, ".output");

const E2E_PORT = Number(process.env.E2E_PORT ?? 4173);
const E2E_BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${E2E_PORT}`;

let previewProcess: ChildProcess | undefined;
let previewLogs = "";

function appendLogs(chunk: Buffer | string): void {
	previewLogs += String(chunk);
	if (previewLogs.length > 20_000) {
		previewLogs = previewLogs.slice(-20_000);
	}
}

function previewEnv(): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...process.env };

	// 让预览服务使用 seed fallback，不触碰真实 PostgreSQL / Redis / MongoDB / 第三方服务。
	const clearedKeys = [
		"POSTGRES_PRISMA_URL",
		"POSTGRES_URL",
		"POSTGRES_URL_NON_POOLING",
		"REDIS_URL",
		"MONGODB_URI",
		"IMAGEKIT_PRIVATE_KEY",
		"GITHUB_TOKEN",
		"GITHUB_ORG_TOKEN",
		"RESEND_API_KEY",
		"OWNER_NOTIFICATION_EMAIL",
		"AUTH_SESSION_SECRET",
		"COLLAB_WS_URL",
		"COLLAB_TOKEN_SECRET",
		"IMAGEKIT_URL_ENDPOINT",
		"VITE_IMAGEKIT_URL_ENDPOINT",
	];
	for (const key of clearedKeys) env[key] = "";
	env.VITE_SITE_URL = "https://dam.luhanxin.com";
	env.NODE_ENV = "production";
	env.HOST = "127.0.0.1";
	env.PORT = String(E2E_PORT);

	// Node 24+ fetch 支持 NODE_USE_ENV_PROXY：把预览服务的出站请求指向不可达代理，
	// 让 GitHub 等外部请求快速失败并走页面自身的 fallback，避免 E2E 等待网络超时。
	env.NODE_USE_ENV_PROXY = "1";
	env.HTTPS_PROXY = "http://127.0.0.1:9";
	env.HTTP_PROXY = "http://127.0.0.1:9";
	env.NO_PROXY = "127.0.0.1,localhost";

	return env;
}

async function waitForServer(timeoutMs = 60_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (
			previewProcess?.exitCode !== null &&
			previewProcess?.exitCode !== undefined
		) {
			throw new Error(
				`预览服务提前退出（code=${previewProcess.exitCode}）\n${previewLogs}`,
			);
		}
		try {
			const response = await fetch(`${E2E_BASE_URL}/robots.txt`, {
				signal: AbortSignal.timeout(2_000),
			});
			if (response.ok) return;
		} catch {
			// 服务尚未就绪，继续轮询
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`等待预览服务超时：${E2E_BASE_URL}\n${previewLogs}`);
}

export async function setup(): Promise<void> {
	if (!existsSync(join(outputDir, "server"))) {
		throw new Error(
			"未找到构建产物 .output，请先执行 `pnpm build` 再运行 E2E 测试。",
		);
	}
	if (!existsSync(viteBin)) {
		throw new Error(`未找到 Vite 可执行文件：${viteBin}`);
	}

	previewProcess = spawn(
		process.execPath,
		[
			viteBin,
			"preview",
			"--host",
			"127.0.0.1",
			"--port",
			String(E2E_PORT),
			"--strictPort",
		],
		{
			cwd: rootDir,
			env: previewEnv(),
			stdio: ["ignore", "pipe", "pipe"],
			detached: process.platform !== "win32",
		},
	);
	previewProcess.stdout?.on("data", appendLogs);
	previewProcess.stderr?.on("data", appendLogs);
	previewProcess.on("error", (error) => {
		appendLogs(`preview spawn error: ${error.message}\n`);
	});

	await waitForServer();
}

async function stopPreview(): Promise<void> {
	const child = previewProcess;
	previewProcess = undefined;
	if (!child || child.exitCode !== null) return;

	const kill = (signal: NodeJS.Signals) => {
		try {
			if (process.platform !== "win32" && child.pid) {
				process.kill(-child.pid, signal);
			} else {
				child.kill(signal);
			}
		} catch {
			try {
				child.kill(signal);
			} catch {
				// 进程已退出
			}
		}
	};

	await new Promise<void>((resolve) => {
		const timer = setTimeout(() => {
			kill("SIGKILL");
			resolve();
		}, 5_000);
		child.once("exit", () => {
			clearTimeout(timer);
			resolve();
		});
		kill("SIGTERM");
	});
}

export async function teardown(): Promise<void> {
	await stopPreview();
}
