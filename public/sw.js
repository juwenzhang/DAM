const CACHE_VERSION = "v1";
const CACHE_PREFIX = "dam-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`;
const PAGE_CACHE = `${CACHE_PREFIX}pages-${CACHE_VERSION}`;
const ASSET_CACHE = `${CACHE_PREFIX}assets-${CACHE_VERSION}`;
const IMAGE_CACHE = `${CACHE_PREFIX}images-${CACHE_VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, PAGE_CACHE, ASSET_CACHE, IMAGE_CACHE];

const CORE_ASSETS = [
	"/",
	"/manifest.webmanifest",
	"/icons/icon-192.png",
	"/icons/icon-512.png",
	"/icons/icon-512-maskable.png",
	"/icons/apple-touch-icon.png",
];

const MAX_PAGES = 40;
const MAX_ASSETS = 80;
const MAX_IMAGES = 120;
const BYPASS_PREFIXES = ["/api/", "/mcp", "/collab"];
const STATIC_ASSET_PATTERN =
	/\.(?:css|js|mjs|json|webmanifest|png|jpe?g|webp|svg|ico|woff2?|ttf|otf)$/i;

const OFFLINE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DAM · Offline</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#221819;color:#f3e7e3;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}
h1{font-size:2rem;letter-spacing:0.08em;margin:0 0 12px}
p{margin:6px 0;color:#c9aeac}
a{display:inline-block;margin-top:16px;color:#e8b4c4;text-decoration:none;border:1px solid #e8b4c455;border-radius:999px;padding:8px 18px}
</style>
</head>
<body>
<main>
<h1>DAM</h1>
<p>当前处于离线状态，请联网后重试。</p>
<p>You are offline. Please reconnect and try again.</p>
<a href="/">重试 / Retry</a>
</main>
</body>
</html>`;

function isCacheableResponse(response) {
	return Boolean(response) && (response.ok || response.type === "opaque");
}

async function trimCache(cache, maxEntries) {
	const keys = await cache.keys();
	const overflow = keys.length - maxEntries;
	if (overflow <= 0) return;
	await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function putInCache(cacheName, request, response, maxEntries) {
	if (!isCacheableResponse(response)) return;
	const cache = await caches.open(cacheName);
	await cache.put(request, response);
	await trimCache(cache, maxEntries);
}

async function handleNavigation(request) {
	try {
		const response = await fetch(request);
		if (response.ok && response.type === "basic") {
			await putInCache(PAGE_CACHE, request, response.clone(), MAX_PAGES);
		}
		return response;
	} catch {
		const cachedPage = await caches.match(request, { ignoreSearch: true });
		if (cachedPage) return cachedPage;
		// 仅根路径回退到预缓存的 App Shell；其他未缓存路由返回离线页，
		// 避免用首页 HTML 冒充子路由内容导致客户端 hydration 不一致。
		const requestUrl = new URL(request.url);
		if (requestUrl.pathname === "/") {
			const cachedShell = await caches.match("/", { ignoreSearch: true });
			if (cachedShell) return cachedShell;
		}
		return new Response(OFFLINE_HTML, {
			status: 200,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
}

async function cacheFirst(request, cacheName, maxEntries) {
	const cache = await caches.open(cacheName);
	const cached = await cache.match(request);
	if (cached) return cached;
	try {
		const response = await fetch(request);
		if (isCacheableResponse(response)) {
			await putInCache(cacheName, request, response.clone(), maxEntries);
		}
		return response;
	} catch {
		return new Response("", { status: 504, statusText: "Offline" });
	}
}

async function staleWhileRevalidate(request, cacheName, maxEntries) {
	const cache = await caches.open(cacheName);
	const cached = await cache.match(request);
	const network = fetch(request)
		.then(async (response) => {
			if (isCacheableResponse(response)) {
				await putInCache(cacheName, request, response.clone(), maxEntries);
			}
			return response;
		})
		.catch(() => cached);
	return cached ?? network;
}

function isStaticAsset(pathname) {
	if (pathname.startsWith("/_build/") || pathname.startsWith("/assets/")) {
		return true;
	}
	if (pathname.startsWith("/icons/")) return true;
	return STATIC_ASSET_PATTERN.test(pathname);
}

function extractShellAssets(html) {
	const urls = new Set();
	const pattern = /(?:src|href)="([^"]+)"/g;
	for (const match of html.matchAll(pattern)) {
		const value = match[1];
		if (!value.startsWith("/") || value.startsWith("//")) continue;
		const pathname = value.split("?")[0];
		if (
			pathname.startsWith("/assets/") ||
			pathname.startsWith("/_build/") ||
			pathname.startsWith("/icons/")
		) {
			urls.add(value);
		}
	}
	return [...urls];
}

async function precacheShell() {
	const shellCache = await caches.open(SHELL_CACHE);
	await Promise.allSettled(
		CORE_ASSETS.map((asset) =>
			shellCache.add(new Request(asset, { cache: "reload" })),
		),
	);
	const shell = await shellCache.match("/");
	if (!shell) return;
	const assetUrls = extractShellAssets(await shell.text());
	if (assetUrls.length === 0) return;
	const assetCache = await caches.open(ASSET_CACHE);
	await Promise.allSettled(
		assetUrls.map((url) => assetCache.add(new Request(url, { cache: "reload" }))),
	);
}

self.addEventListener("install", (event) => {
	event.waitUntil(precacheShell());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter(
						(key) =>
							key.startsWith(CACHE_PREFIX) &&
							!ACTIVE_CACHES.includes(key),
					)
					.map((key) => caches.delete(key)),
			);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("message", (event) => {
	if (event.data && event.data.type === "SKIP_WAITING") {
		self.skipWaiting();
	}
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") return;

	const url = new URL(request.url);
	if (!url.protocol.startsWith("http")) return;

	if (
		url.origin === self.location.origin &&
		BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
	) {
		return;
	}

	if (request.mode === "navigate") {
		event.respondWith(handleNavigation(request));
		return;
	}

	if (url.origin === self.location.origin) {
		if (url.pathname === "/manifest.webmanifest") {
			event.respondWith(staleWhileRevalidate(request, SHELL_CACHE, 20));
			return;
		}
		if (isStaticAsset(url.pathname)) {
			event.respondWith(cacheFirst(request, ASSET_CACHE, MAX_ASSETS));
		}
		return;
	}

	if (request.destination === "image") {
		event.respondWith(cacheFirst(request, IMAGE_CACHE, MAX_IMAGES));
		return;
	}

	if (request.destination === "font" || request.destination === "style") {
		event.respondWith(staleWhileRevalidate(request, ASSET_CACHE, MAX_ASSETS));
	}
});
