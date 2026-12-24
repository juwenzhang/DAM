import { paraglideVitePlugin } from "@inlang/paraglide-js";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv, type PluginOption } from "vite";
import mkcert from "vite-plugin-mkcert";

const DEV_DOMAIN = "dam.luhanxin.com";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), "VITE_");
	const useDevHttps =
		process.env.VITE_DEV_HTTPS === "true" || env.VITE_DEV_HTTPS === "true";

	const plugins: PluginOption[] = [
		devtools(),
		paraglideVitePlugin({
			project: "./project.inlang",
			outdir: "./src/paraglide",
			strategy: ["url", "baseLocale"],
		}),
		nitro(),
		tailwindcss(),
		tanstackStart(),
		viteReact(),
		babel({ presets: [reactCompilerPreset()] }),
	];

	if (useDevHttps) {
		// 参考 infra-sso vite-config：VITE_DEV_HTTPS=true 时由 mkcert 直接签本地证书，
		// Vite 自身监听 HTTPS；未开启时保持 HTTP，由 Caddy 终结 TLS。
		const debug = process.env.DEBUG ?? "";
		if (!debug.includes("mkcert")) {
			process.env.DEBUG = debug
				? `${debug},-vite:plugin:mkcert*`
				: "-vite:plugin:mkcert*";
		}
		plugins.push(
			mkcert({
				hosts: [DEV_DOMAIN, "localhost"],
				savePath: "./certs",
				force: true,
			}),
		);
	}

	return {
		resolve: { tsconfigPaths: true },
		server: {
			port: 3000,
			...(useDevHttps ? { host: true } : {}),
			// 本地域名开发：配合 deploy/caddy/Caddyfile 或 docker compose 的 Caddy 反代
			allowedHosts: [DEV_DOMAIN, "localhost", "127.0.0.1"],
		},
		plugins,
	};
});
