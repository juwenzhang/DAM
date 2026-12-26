import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, ExternalLink, FileJson, KeySquare } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { pageHead } from "#/lib/seo";

const SWAGGER_VERSION = "5.17.14";
const SWAGGER_CSS = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui.css`;
const SWAGGER_JS = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui-bundle.js`;

const SWAGGER_THEME_CSS = `
.dam-swagger .swagger-ui {
	background: transparent;
	color: var(--ink);
	color-scheme: inherit;
	font-family: 'Plus Jakarta Sans', 'Noto Sans SC', 'PingFang SC', ui-sans-serif, system-ui, sans-serif;
}
.dam-swagger .swagger-ui .topbar { display: none; }
.dam-swagger .swagger-ui .wrapper { max-width: none; padding: 0; }
.dam-swagger .swagger-ui .info { margin: 0 0 24px; }
.dam-swagger .swagger-ui .info .title,
.dam-swagger .swagger-ui .info .title small,
.dam-swagger .swagger-ui .info .title small pre,
.dam-swagger .swagger-ui .info h1,
.dam-swagger .swagger-ui .info h2,
.dam-swagger .swagger-ui .info h3,
.dam-swagger .swagger-ui .info h4,
.dam-swagger .swagger-ui .info h5,
.dam-swagger .swagger-ui .info p,
.dam-swagger .swagger-ui .info li,
.dam-swagger .swagger-ui .info table,
.dam-swagger .swagger-ui .info .base-url,
.dam-swagger .swagger-ui .opblock-tag,
.dam-swagger .swagger-ui .opblock-tag small,
.dam-swagger .swagger-ui .opblock .opblock-summary-path,
.dam-swagger .swagger-ui .opblock .opblock-summary-description,
.dam-swagger .swagger-ui .opblock-description-wrapper,
.dam-swagger .swagger-ui .opblock-description-wrapper h4,
.dam-swagger .swagger-ui .opblock-description-wrapper p,
.dam-swagger .swagger-ui .opblock-title_normal,
.dam-swagger .swagger-ui .opblock-title_normal h4,
.dam-swagger .swagger-ui .opblock-title_normal p,
.dam-swagger .swagger-ui .responses-inner h4,
.dam-swagger .swagger-ui .responses-inner h5,
.dam-swagger .swagger-ui .parameters-col_name,
.dam-swagger .swagger-ui .parameter__name,
.dam-swagger .swagger-ui .parameter__type,
.dam-swagger .swagger-ui .parameter__in,
.dam-swagger .swagger-ui .response-col_status,
.dam-swagger .swagger-ui .response-col_description,
.dam-swagger .swagger-ui .response-col_links,
.dam-swagger .swagger-ui table thead tr th,
.dam-swagger .swagger-ui table thead tr td,
.dam-swagger .swagger-ui .model-title,
.dam-swagger .swagger-ui .model,
.dam-swagger .swagger-ui .property,
.dam-swagger .swagger-ui .markdown p,
.dam-swagger .swagger-ui .renderedMarkdown p,
.dam-swagger .swagger-ui .tab li,
.dam-swagger .swagger-ui .tab li button.tablinks,
.dam-swagger .swagger-ui .json-schema-2020-12__title,
.dam-swagger .swagger-ui .json-schema-2020-12-keyword__name--primary,
.dam-swagger .swagger-ui .json-schema-2020-12-keyword__value--primary,
.dam-swagger .swagger-ui .json-schema-2020-12__attribute { color: var(--ink); }
.dam-swagger .swagger-ui .info .title small.version-stamp {
	background: var(--chip-bg);
	color: var(--ink-soft);
}
.dam-swagger .swagger-ui .opblock-tag { border-bottom-color: var(--line); }
.dam-swagger .swagger-ui .scheme-container {
	background: transparent;
	box-shadow: none;
	margin: 0 0 20px;
	padding: 0;
}
.dam-swagger .swagger-ui .opblock {
	background: color-mix(in oklab, var(--surface-solid) 62%, transparent) !important;
	border: 1px solid var(--line) !important;
	border-radius: 12px;
	box-shadow: none;
}
.dam-swagger .swagger-ui .opblock .opblock-summary { border-bottom-color: transparent; }
.dam-swagger .swagger-ui .opblock.is-open .opblock-summary { border-bottom-color: var(--line); }
.dam-swagger .swagger-ui .opblock .opblock-summary-method { text-shadow: none; }
.dam-swagger .swagger-ui .opblock .opblock-summary-path__deprecated { color: var(--ink-soft); }
.dam-swagger .swagger-ui .opblock .opblock-section-header {
	background: color-mix(in oklab, var(--void) 55%, transparent);
	border: 1px solid var(--line);
	box-shadow: none;
}
.dam-swagger .swagger-ui .opblock .opblock-section-header h4 { color: var(--ink); }
.dam-swagger .swagger-ui .opblock .opblock-section-header label { color: var(--ink-soft); }
.dam-swagger .swagger-ui .opblock-body { color: var(--ink); }
.dam-swagger .swagger-ui input[type='email'],
.dam-swagger .swagger-ui input[type='file'],
.dam-swagger .swagger-ui input[type='password'],
.dam-swagger .swagger-ui input[type='search'],
.dam-swagger .swagger-ui input[type='text'],
.dam-swagger .swagger-ui textarea,
.dam-swagger .swagger-ui select {
	background: var(--surface-solid) !important;
	border: 1px solid var(--line-strong) !important;
	box-shadow: none;
	color: var(--ink) !important;
}
.dam-swagger .swagger-ui select option {
	background: var(--surface-solid);
	color: var(--ink);
}
.dam-swagger .swagger-ui .filter .operation-filter-input {
	background: var(--surface-solid);
	border: 1px solid var(--line-strong);
	color: var(--ink);
}
.dam-swagger .swagger-ui .btn {
	background: var(--surface-solid);
	border-color: var(--line-strong);
	box-shadow: none;
	color: var(--ink);
}
.dam-swagger .swagger-ui .btn:hover { background: var(--void-soft); }
.dam-swagger .swagger-ui .btn.authorize {
	background: transparent;
	border-color: var(--sakura);
	color: var(--sakura);
}
.dam-swagger .swagger-ui .btn.authorize svg { fill: var(--sakura); }
.dam-swagger .swagger-ui .btn.execute {
	background: var(--sakura);
	border-color: var(--sakura);
	color: #38101e;
}
.dam-swagger .swagger-ui .tab li button.tablinks {
	background: transparent;
	color: var(--ink-soft);
}
.dam-swagger .swagger-ui .tab li.active button.tablinks {
	border-bottom-color: var(--sakura);
	color: var(--ink);
}
.dam-swagger .swagger-ui table thead tr td,
.dam-swagger .swagger-ui table thead tr th { border-bottom-color: var(--line); }
.dam-swagger .swagger-ui .opblock-body pre.microlight,
.dam-swagger .swagger-ui .highlight-code,
.dam-swagger .swagger-ui .highlight-code .microlight {
	background: var(--void-deep) !important;
	border-radius: 8px;
	color: var(--ink) !important;
}
.dam-swagger .swagger-ui .markdown code,
.dam-swagger .swagger-ui .renderedMarkdown code {
	background: var(--chip-bg);
	color: var(--sakura);
}
.dam-swagger .swagger-ui .markdown pre,
.dam-swagger .swagger-ui .renderedMarkdown pre { color: var(--ink); }
.dam-swagger .swagger-ui section.models,
.dam-swagger .swagger-ui .model-box {
	background: color-mix(in oklab, var(--void) 45%, transparent);
	border-color: var(--line);
}
.dam-swagger .swagger-ui section.models .model-container { background: transparent; }
.dam-swagger .swagger-ui section.models .model-container:hover { background: var(--chip-bg); }
.dam-swagger .swagger-ui .json-schema-2020-12 {
	background-color: color-mix(in oklab, var(--void) 45%, transparent);
}
.dam-swagger .swagger-ui .json-schema-2020-12-body,
.dam-swagger .swagger-ui .json-schema-2020-12-keyword__children { border-left-color: var(--line); }
.dam-swagger .swagger-ui .json-schema-2020-12__attribute--primary { color: var(--sakura); }
.dam-swagger .swagger-ui .json-schema-2020-12-keyword--description { color: var(--ink-soft); }
.dam-swagger .swagger-ui .dialog-ux .modal-ux {
	background: var(--void-soft);
	border: 1px solid var(--line-strong);
	box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
	color: var(--ink);
}
.dam-swagger .swagger-ui .dialog-ux .modal-ux-header { border-bottom-color: var(--line); }
.dam-swagger .swagger-ui .dialog-ux .modal-ux-header h3,
.dam-swagger .swagger-ui .dialog-ux .modal-ux-content h4,
.dam-swagger .swagger-ui .dialog-ux .modal-ux-content p,
.dam-swagger .swagger-ui .dialog-ux .modal-ux-content h2 { color: var(--ink); }
.dam-swagger .swagger-ui .dialog-ux .modal-ux-header .close-modal svg { fill: var(--ink); }
.dam-swagger .swagger-ui .auth-container { border-bottom-color: var(--line); }
.dam-swagger .swagger-ui .scopes h2,
.dam-swagger .swagger-ui .scope-def { color: var(--ink); }
.dam-swagger .swagger-ui .errors-wrapper {
	background: color-mix(in oklab, #e05a5a 12%, transparent);
	border-color: #e05a5a;
}
`;

interface SwaggerBundle {
	(config: Record<string, unknown>): unknown;
	presets?: { apis?: unknown };
}

function getSwaggerBundle(): SwaggerBundle | null {
	if (typeof window === "undefined") return null;
	const candidate = (window as unknown as { SwaggerUIBundle?: SwaggerBundle })
		.SwaggerUIBundle;
	return candidate ?? null;
}

function isLightTheme(): boolean {
	const attribute = document.documentElement.getAttribute("data-theme");
	if (attribute === "light") return true;
	if (attribute === "dark") return false;
	return window.matchMedia("(prefers-color-scheme: light)").matches;
}

function ensureSwaggerStyle(): void {
	if (!document.querySelector('link[data-dam-swagger-css="1"]')) {
		const link = document.createElement("link");
		link.rel = "stylesheet";
		link.href = SWAGGER_CSS;
		link.dataset.damSwaggerCss = "1";
		document.head.appendChild(link);
	}
	if (!document.querySelector('style[data-dam-swagger-theme="1"]')) {
		const style = document.createElement("style");
		style.dataset.damSwaggerTheme = "1";
		style.textContent = SWAGGER_THEME_CSS;
		document.head.appendChild(style);
	}
}

function loadSwaggerScript(): Promise<void> {
	if (getSwaggerBundle()) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const existing = document.querySelector<HTMLScriptElement>(
			'script[data-dam-swagger-js="1"]',
		);
		if (existing) {
			if (existing.dataset.loaded === "1") {
				resolve();
				return;
			}
			existing.addEventListener("load", () => resolve(), { once: true });
			existing.addEventListener(
				"error",
				() => reject(new Error("Swagger UI script failed to load")),
				{ once: true },
			);
			return;
		}
		const script = document.createElement("script");
		script.src = SWAGGER_JS;
		script.async = true;
		script.dataset.damSwaggerJs = "1";
		script.addEventListener(
			"load",
			() => {
				script.dataset.loaded = "1";
				resolve();
			},
			{ once: true },
		);
		script.addEventListener(
			"error",
			() => reject(new Error("Swagger UI script failed to load")),
			{ once: true },
		);
		document.body.appendChild(script);
	});
}

function ApiSwaggerViewer() {
	const containerRef = useRef<HTMLDivElement>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		let cancelled = false;
		let renderedLightTheme: boolean | null = null;
		const mediaQuery = window.matchMedia("(prefers-color-scheme: light)");

		const render = () => {
			const bundle = getSwaggerBundle();
			if (!bundle) {
				setFailed(true);
				return;
			}
			const light = isLightTheme();
			renderedLightTheme = light;
			container.innerHTML = "";
			bundle({
				url: "/api/v1/openapi.json",
				domNode: container,
				deepLinking: true,
				layout: "BaseLayout",
				presets: bundle.presets?.apis ? [bundle.presets.apis] : [],
				syntaxHighlight: {
					activated: true,
					theme: light ? "idea" : "agate",
				},
			});
		};

		const syncTheme = () => {
			if (cancelled || isLightTheme() === renderedLightTheme) return;
			render();
		};

		const observer = new MutationObserver(syncTheme);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});
		mediaQuery.addEventListener("change", syncTheme);

		ensureSwaggerStyle();
		loadSwaggerScript()
			.then(() => {
				if (!cancelled) render();
			})
			.catch(() => {
				if (!cancelled) setFailed(true);
			});

		return () => {
			cancelled = true;
			observer.disconnect();
			mediaQuery.removeEventListener("change", syncTheme);
			container.innerHTML = "";
		};
	}, []);

	if (failed) {
		return (
			<div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-5 text-sm text-red-200">
				Swagger UI 加载失败。你可以直接访问{" "}
				<a
					href="/api/v1/openapi.json"
					className="underline underline-offset-2"
					target="_blank"
					rel="noreferrer"
				>
					/api/v1/openapi.json
				</a>{" "}
				查看 OpenAPI 文档。
			</div>
		);
	}

	return (
		<div
			ref={containerRef}
			className="dam-swagger min-h-80 overflow-hidden rounded-xl border border-(--line) bg-card p-4 md:p-5"
		/>
	);
}

export const Route = createFileRoute("/api-docs")({
	head: () =>
		pageHead({
			title: "API 文档 | DAM",
			description: "DAM /api/v1 REST API 文档、认证方式与在线调试",
			path: "/api-docs",
		}),
	component: ApiDocsRoute,
});

function ApiDocsRoute() {
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="DAM · API DOCS"
				title="API 文档"
				sub="浏览 OpenAPI 规范并在线调试 /api/v1 接口。使用 API Key 或浏览器 Cookie 登录态访问。"
				action={
					<div className="flex flex-wrap items-center gap-2">
						<Button asChild size="lg">
							<Link to="/account/mcp/api-keys" preload="intent">
								<KeySquare size={16} aria-hidden="true" />
								获取 API Key
							</Link>
						</Button>
						<Button asChild size="lg" variant="outline">
							<a
								href="/api/v1/openapi.json"
								target="_blank"
								rel="noreferrer"
								className="inline-flex items-center gap-2"
							>
								<FileJson size={16} aria-hidden="true" />
								OpenAPI JSON
								<ExternalLink size={14} aria-hidden="true" />
							</a>
						</Button>
					</div>
				}
			/>

			<Card className="island-shell hud-corners mt-8 rounded-2xl p-5 md:p-6">
				<div className="flex items-start gap-3">
					<span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<BookOpen size={16} aria-hidden="true" />
					</span>
					<div className="min-w-0 space-y-2 text-sm leading-7 text-(--ink-soft)">
						<p className="font-semibold text-(--ink)">快速开始</p>
						<p>
							在{" "}
							<Link
								to="/account/mcp/api-keys"
								preload="intent"
								className="font-medium text-(--sakura) underline underline-offset-2"
							>
								个人 API Key 管理页
							</Link>{" "}
							创建限时 API Key 后，在请求头携带{" "}
							<code className="rounded bg-(--chip-bg) px-1.5 py-0.5 font-mono text-xs">
								Authorization: Bearer &lt;dam_key_...&gt;
							</code>{" "}
							或{" "}
							<code className="rounded bg-(--chip-bg) px-1.5 py-0.5 font-mono text-xs">
								X-API-Key
							</code>
							。API Key 按 scope 授权；未登录请求只能读取公开内容并按 IP +
							User-Agent 限流。
						</p>
						<p>
							OpenAPI 规范同时提供 JSON 版本：{" "}
							<a
								href="/api/v1/openapi.json"
								className="font-mono text-xs text-(--sakura) underline underline-offset-2"
							>
								/api/v1/openapi.json
							</a>
						</p>
					</div>
				</div>
			</Card>

			<div className="mt-8">
				<ApiSwaggerViewer />
			</div>
		</div>
	);
}
