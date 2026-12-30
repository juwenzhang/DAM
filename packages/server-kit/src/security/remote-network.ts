import { lookup, resolveSrv } from "node:dns/promises";
import { isIP } from "node:net";

export function isPrivateIp(ip: string): boolean {
	if (ip.includes(":")) {
		const lower = ip.toLowerCase();
		if (lower === "::1" || lower === "::") return true;
		if (
			lower.startsWith("fe80:") ||
			lower.startsWith("fc") ||
			lower.startsWith("fd")
		) {
			return true;
		}
		const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
		if (mapped) return isPrivateIp(mapped[1]);
		return false;
	}
	const parts = ip.split(".").map(Number);
	if (
		parts.length !== 4 ||
		parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
	) {
		return true;
	}
	const [a, b] = parts;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
	if (a === 169 && b === 254) return true; // link-local / cloud metadata
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 168) return true;
	if (a === 192 && b === 0 && parts[2] === 0) return true;
	if (a >= 224) return true;
	return false;
}

export interface AssertHostAllowedOptions {
	/** 允许本地 / 内网地址（如自建 Ollama），元数据主机始终拒绝 */
	allowPrivate?: boolean;
}

export async function assertHostAllowed(
	rawHost: string,
	options: AssertHostAllowedOptions = {},
): Promise<void> {
	const host = rawHost
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, "");
	if (!host) throw new Error("连接地址缺少 host");
	if (host === "metadata.google.internal") {
		throw new Error("不允许连接本地/内网主机");
	}
	const isLocalName =
		host === "localhost" ||
		/\.(local|internal|localhost|localdomain|home\.arpa)$/.test(host);
	if (isLocalName) {
		if (options.allowPrivate) return;
		throw new Error("不允许连接本地/内网主机");
	}
	if (isIP(host)) {
		if (isPrivateIp(host) && !options.allowPrivate) {
			throw new Error("不允许连接本地/内网 IP 地址");
		}
		return;
	}
	let addresses: Array<{ address: string }>;
	try {
		addresses = await lookup(host, { all: true, verbatim: true });
	} catch {
		throw new Error(`无法解析主机: ${host}`);
	}
	if (addresses.length === 0) throw new Error(`无法解析主机: ${host}`);
	for (const { address } of addresses) {
		if (isPrivateIp(address) && !options.allowPrivate) {
			throw new Error(`主机 ${host} 解析到内网地址，已拒绝`);
		}
	}
}

export async function assertMongoSrvAllowed(hostname: string): Promise<void> {
	let records: Array<{ name: string }>;
	try {
		records = await resolveSrv(`_mongodb._tcp.${hostname}`);
	} catch {
		throw new Error(`无法解析 MongoDB SRV 记录: ${hostname}`);
	}
	if (records.length === 0) {
		throw new Error(`MongoDB SRV 未返回任何节点: ${hostname}`);
	}
	for (const record of records) {
		await assertHostAllowed(record.name);
	}
}

/** 容错清理连接 URL：去掉外层引号、误粘贴的 KEY= 前缀、空白与换行 */
export function normalizeConnectionUrl(raw: string): string {
	let value = raw.trim();
	value = value.replace(
		/^(?:DATABASE_URL|REDIS_URL|MONGODB_URI|ELASTICSEARCH_URL|CLICKHOUSE_URL|KAFKA_BROKERS|RABBITMQ_URL|PULSAR_URL|MQTT_URL|QDRANT_URL|MILVUS_URL|WEAVIATE_URL|CHROMADB_URL|NEO4J_URL|ETCD_ENDPOINTS|CONSUL_HTTP_ADDR|NACOS_URL|ZOOKEEPER_URL)\s*=\s*/i,
		"",
	);
	value = value.replace(/^['"`<]+|['"`>]+$/g, "");
	value = value.replace(/\s+/g, "");
	return value;
}

export interface HttpConnectionLike {
	url?: string;
	host?: string;
	port?: number;
	user?: string;
	password?: string;
	ssl?: boolean;
}

export interface HttpEndpoint {
	base: string;
	user: string;
	password: string;
}

/**
 * 解析 HTTP 型连接（Elasticsearch / ClickHouse / 向量库 / 注册中心等）：
 * 将 URL 中的用户名密码剥离出来，返回 base 与凭据，方便调用方自行拼装鉴权头。
 */
export function resolveHttpEndpoint(
	conn: HttpConnectionLike,
	defaultPort: number,
	schemeAliases: Record<string, string> = {},
): HttpEndpoint {
	let base: URL;
	if (conn.url?.trim()) {
		let raw = conn.url.trim();
		for (const [from, to] of Object.entries(schemeAliases)) {
			raw = raw.replace(new RegExp(`^${from}:`, "i"), to);
		}
		base = new URL(raw);
	} else {
		const host = conn.host?.trim();
		if (!host) throw new Error("连接地址缺少 host");
		base = new URL(
			`${conn.ssl ? "https" : "http"}://${host}:${conn.port || defaultPort}`,
		);
	}
	const user = decodeURIComponent(base.username) || conn.user?.trim() || "";
	const password = decodeURIComponent(base.password) || conn.password || "";
	base.username = "";
	base.password = "";
	base.search = "";
	base.hash = "";
	return { base: base.toString().replace(/\/+$/, ""), user, password };
}

export function basicAuthHeader(user: string, password: string): string {
	return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

export function bearerAuthHeader(token: string): string {
	return `Bearer ${token}`;
}

export function clampInt(
	value: unknown,
	fallback: number,
	min: number,
	max: number,
): number {
	const parsed =
		typeof value === "number" && Number.isInteger(value)
			? value
			: typeof value === "string" && /^\d+$/.test(value.trim())
				? Number(value.trim())
				: undefined;
	if (parsed === undefined) return fallback;
	return Math.min(Math.max(parsed, min), max);
}

export function optionalTrimmedString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== ""
		? value.trim()
		: undefined;
}

export function requireTrimmedString(value: unknown, name: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new Error(`缺少参数 ${name}`);
	}
	return value.trim();
}

export function parseOptionalObject(
	value: unknown,
	label: string,
): Record<string, unknown> | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== "object" || Array.isArray(value)) {
		throw new Error(`${label} 必须是 JSON 对象`);
	}
	return value as Record<string, unknown>;
}
