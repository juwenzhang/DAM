import { connect } from "node:net";
import type {
	RemoteMcpConnection,
	RemoteToolResponse,
} from "@dam/contracts/mcp/remote";
import {
	operationErrorResult,
	textResult,
} from "@dam/server-kit/mcp/result.server";
import {
	assertHostAllowed,
	basicAuthHeader,
	clampInt,
	type HttpEndpoint,
	normalizeConnectionUrl,
	optionalTrimmedString,
	parseOptionalObject,
	requireTrimmedString,
	resolveHttpEndpoint,
} from "@dam/server-kit/security/remote-network";
import { REGISTER_CONFIG_TYPES, type RegisterConfigType } from "./tools";

const DEFAULT_PORTS: Record<RegisterConfigType, number> = {
	etcd: 2379,
	zookeeper: 2181,
	nacos: 8848,
	consul: 8500,
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHostPort(
	entry: string,
	defaultPort: number,
): { host: string; port: number } {
	const value = entry.trim();
	if (value.startsWith("[")) {
		const end = value.indexOf("]");
		if (end === -1) throw new Error("连接地址格式错误");
		const host = value.slice(1, end);
		const rest = value.slice(end + 1);
		const port = rest.startsWith(":") ? Number(rest.slice(1)) : defaultPort;
		if (!Number.isInteger(port) || port < 1 || port > 65535) {
			throw new Error("端口不合法");
		}
		return { host, port };
	}
	const firstColon = value.indexOf(":");
	const lastColon = value.lastIndexOf(":");
	if (firstColon !== -1 && firstColon === lastColon) {
		const host = value.slice(0, firstColon);
		const portRaw = value.slice(firstColon + 1);
		if (!/^\d+$/.test(portRaw)) throw new Error("端口不合法");
		const port = Number(portRaw);
		if (!Number.isInteger(port) || port < 1 || port > 65535) {
			throw new Error("端口不合法");
		}
		return { host, port };
	}
	return { host: value, port: defaultPort };
}

function parseZkHosts(conn: RemoteMcpConnection): Array<{
	host: string;
	port: number;
}> {
	let raw = conn.url?.trim();
	if (raw) {
		const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i);
		if (schemeMatch) {
			const scheme = schemeMatch[1].toLowerCase();
			if (!["zookeeper", "zk"].includes(scheme)) {
				throw new Error("ZooKeeper 地址请使用 zookeeper://host:port 格式");
			}
			raw = raw.slice(schemeMatch[0].length);
		}
		raw = raw.split(/[/?#]/)[0];
	} else {
		raw = conn.host?.trim() ?? "";
	}
	if (!raw) throw new Error("连接地址缺少 ZooKeeper 节点");
	const entries = raw
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	if (entries.length === 0) throw new Error("连接地址缺少 ZooKeeper 节点");
	return entries.map((entry) => parseHostPort(entry, conn.port || 2181));
}

async function validateRegisterConnection(
	conn: RemoteMcpConnection,
	type: RegisterConfigType,
): Promise<void> {
	if (type === "zookeeper") {
		const hosts = parseZkHosts(conn);
		for (const host of hosts) {
			await assertHostAllowed(host.host);
		}
		return;
	}
	if (conn.url?.trim()) {
		let parsed: URL;
		try {
			parsed = new URL(conn.url.trim());
		} catch {
			throw new Error("连接 URL 格式错误");
		}
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			throw new Error("仅支持 HTTP(S) 管理接口地址");
		}
		await assertHostAllowed(parsed.hostname);
	} else {
		await assertHostAllowed(conn.host ?? "");
	}
	if (
		conn.port !== undefined &&
		(!Number.isInteger(conn.port) || conn.port < 1 || conn.port > 65535)
	) {
		throw new Error("端口不合法");
	}
}

interface RequestOptions {
	method?: string;
	body?: unknown;
	headers?: Record<string, string>;
	formBody?: URLSearchParams;
}

async function fetchJsonUrl(
	url: string,
	options: RequestOptions = {},
): Promise<unknown> {
	const headers: Record<string, string> = {
		Accept: "application/json",
		...options.headers,
	};
	let body: string | undefined;
	if (options.formBody) {
		headers["Content-Type"] = "application/x-www-form-urlencoded";
		body = options.formBody.toString();
	} else if (options.body !== undefined) {
		headers["Content-Type"] = "application/json";
		body = JSON.stringify(options.body);
	}
	const response = await fetch(url, {
		method: options.method ?? (body !== undefined ? "POST" : "GET"),
		headers,
		body,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
	}
	if (!text) return {};
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

async function fetchTextUrl(
	url: string,
	headers: Record<string, string> = {},
): Promise<string> {
	const response = await fetch(url, {
		headers: { Accept: "*/*", ...headers },
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
	}
	return text;
}

/* ── etcd v3 JSON gateway ── */

function decodeBase64Text(value: unknown): string {
	if (typeof value !== "string") return "";
	return Buffer.from(value, "base64").toString("utf8");
}

function truncateText(value: string, max = 10_000): string {
	return value.length > max ? `${value.slice(0, max)}…` : value;
}

function encodeBase64(value: string): string {
	return Buffer.from(value, "utf8").toString("base64");
}

function etcdPrefixRangeEnd(prefix: string): string {
	const bytes = Array.from(Buffer.from(prefix, "utf8"));
	for (let i = bytes.length - 1; i >= 0; i--) {
		if (bytes[i] < 0xff) {
			bytes[i] += 1;
			return Buffer.from(bytes.slice(0, i + 1)).toString("base64");
		}
	}
	return Buffer.from([0]).toString("base64");
}

async function etcdAuthToken(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
): Promise<string | undefined> {
	if (conn.apiKey?.trim()) return conn.apiKey.trim();
	const user = endpoint.user || conn.user?.trim() || "";
	const password = endpoint.password || conn.password || "";
	if (!user && !password) return undefined;
	const data = await fetchJsonUrl(`${endpoint.base}/v3/auth/authenticate`, {
		method: "POST",
		body: { name: user, password },
	});
	if (!isRecord(data) || typeof data.token !== "string" || !data.token) {
		throw new Error("etcd 认证失败：未返回 token");
	}
	return data.token;
}

async function etcdPost(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	path: string,
	body: Record<string, unknown>,
): Promise<unknown> {
	const token = await etcdAuthToken(conn, endpoint);
	const headers: Record<string, string> = {};
	if (token) headers.Authorization = token;
	const data = await fetchJsonUrl(`${endpoint.base}${path}`, {
		method: "POST",
		headers,
		body,
	});
	if (isRecord(data)) {
		const message =
			typeof data.error === "string"
				? data.error
				: typeof data.message === "string"
					? data.message
					: undefined;
		if (message) throw new Error(`etcd: ${message}`);
	}
	return data;
}

function mapEtcdKv(
	item: unknown,
	includeValue: boolean,
): Record<string, unknown> {
	if (!isRecord(item)) return {};
	const result: Record<string, unknown> = {
		key: decodeBase64Text(item.key),
	};
	if (includeValue) {
		result.value = truncateText(decodeBase64Text(item.value));
	}
	result.createRevision = item.create_revision ?? item.createRevision;
	result.modRevision = item.mod_revision ?? item.modRevision;
	result.version = item.version;
	result.lease = item.lease;
	return result;
}

async function runEtcdTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "cluster_status": {
			const data = await etcdPost(conn, endpoint, "/v3/maintenance/status", {});
			if (!isRecord(data)) return data;
			return {
				version: data.version,
				dbSize: data.dbSize ?? data.db_size,
				leader: data.leader,
				raftIndex: data.raftIndex ?? data.raft_index,
				raftTerm: data.raftTerm ?? data.raft_term,
				raftAppliedIndex: data.raftAppliedIndex ?? data.raft_applied_index,
				errors: data.errors,
			};
		}
		case "list_members": {
			const data = await etcdPost(
				conn,
				endpoint,
				"/v3/cluster/member/list",
				{},
			);
			const members =
				isRecord(data) && Array.isArray(data.members) ? data.members : [];
			return {
				members: members.map((member) => {
					if (!isRecord(member)) return member;
					return {
						id: member.ID ?? member.id,
						name: member.name,
						peerURLs: member.peerURLs ?? member.peer_urls,
						clientURLs: member.clientURLs ?? member.client_urls,
						isLearner: member.isLearner ?? member.is_learner,
					};
				}),
			};
		}
		case "get_key": {
			const key = requireTrimmedString(args.key, "key");
			const data = await etcdPost(conn, endpoint, "/v3/kv/range", {
				key: encodeBase64(key),
			});
			const kvs = isRecord(data) && Array.isArray(data.kvs) ? data.kvs : [];
			return {
				key,
				kvs: kvs.map((item) => mapEtcdKv(item, true)),
				count: isRecord(data) ? data.count : kvs.length,
			};
		}
		case "list_keys": {
			const prefix = requireTrimmedString(args.prefix, "prefix");
			const limit = clampInt(args.limit, 100, 1, 200);
			const data = await etcdPost(conn, endpoint, "/v3/kv/range", {
				key: encodeBase64(prefix),
				range_end: etcdPrefixRangeEnd(prefix),
				limit,
				...(args.keysOnly === true ? { keys_only: true } : {}),
			});
			const kvs = isRecord(data) && Array.isArray(data.kvs) ? data.kvs : [];
			return {
				prefix,
				kvs: kvs.map((item) => mapEtcdKv(item, args.keysOnly !== true)),
				count: isRecord(data) ? data.count : kvs.length,
				more: isRecord(data) ? data.more : false,
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Consul HTTP API ── */

function consulHeaders(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
): Record<string, string> {
	const headers: Record<string, string> = { Accept: "application/json" };
	if (conn.apiKey?.trim()) {
		headers["X-Consul-Token"] = conn.apiKey.trim();
	} else if (endpoint.user || endpoint.password) {
		headers.Authorization = basicAuthHeader(endpoint.user, endpoint.password);
	}
	return headers;
}

function encodePathKey(key: string): string {
	return key
		.split("/")
		.map((segment) => encodeURIComponent(segment))
		.join("/");
}

async function consulGet(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	path: string,
	params: Record<string, string | undefined> = {},
): Promise<unknown> {
	const url = new URL(`${endpoint.base}${path}`);
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== "") url.searchParams.set(key, value);
	}
	return fetchJsonUrl(url.toString(), {
		headers: consulHeaders(conn, endpoint),
	});
}

function decodeConsulValue(value: unknown): string | null {
	if (typeof value !== "string") return null;
	return truncateText(Buffer.from(value, "base64").toString("utf8"));
}

function mapConsulKv(item: unknown): unknown {
	if (!isRecord(item)) return item;
	return {
		key: item.Key,
		value: decodeConsulValue(item.Value),
		flags: item.Flags,
		createIndex: item.CreateIndex,
		modifyIndex: item.ModifyIndex,
		lockIndex: item.LockIndex,
		session: item.Session,
	};
}

async function runConsulTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const dc = optionalTrimmedString(args.dc);
	switch (tool) {
		case "cluster_status": {
			const [leader, peers] = await Promise.all([
				consulGet(conn, endpoint, "/v1/status/leader"),
				consulGet(conn, endpoint, "/v1/status/peers"),
			]);
			return { leader, peers };
		}
		case "list_services": {
			const data = await consulGet(conn, endpoint, "/v1/catalog/services", {
				dc,
			});
			if (!isRecord(data)) return { services: [] };
			return {
				services: Object.entries(data).map(([name, tags]) => ({
					name,
					tags,
				})),
			};
		}
		case "service_instances": {
			const name = requireTrimmedString(args.name, "name");
			const data = await consulGet(
				conn,
				endpoint,
				`/v1/catalog/service/${encodeURIComponent(name)}`,
				{ dc },
			);
			const instances = Array.isArray(data) ? data : [];
			return {
				service: name,
				instances: instances.slice(0, 200).map((item) => {
					if (!isRecord(item)) return item;
					return {
						node: item.Node,
						address: item.Address,
						serviceId: item.ServiceID,
						serviceName: item.ServiceName,
						servicePort: item.ServicePort,
						serviceTags: item.ServiceTags,
						serviceMeta: item.ServiceMeta,
						datacenter: item.Datacenter,
						taggedAddresses: item.TaggedAddresses,
					};
				}),
			};
		}
		case "service_health": {
			const name = requireTrimmedString(args.name, "name");
			const data = await consulGet(
				conn,
				endpoint,
				`/v1/health/service/${encodeURIComponent(name)}`,
				{
					dc,
					passing: args.passing === true ? "true" : undefined,
				},
			);
			const entries = Array.isArray(data) ? data : [];
			return {
				service: name,
				entries: entries.slice(0, 200).map((item) => {
					if (!isRecord(item)) return item;
					const node = isRecord(item.Node) ? item.Node : {};
					const service = isRecord(item.Service) ? item.Service : {};
					const checks = Array.isArray(item.Checks) ? item.Checks : [];
					return {
						node: {
							node: node.Node,
							address: node.Address,
						},
						service: {
							id: service.ID,
							service: service.Service,
							address: service.Address,
							port: service.Port,
							tags: service.Tags,
							meta: service.Meta,
						},
						checks: checks.map((check) =>
							isRecord(check)
								? {
										checkId: check.CheckID,
										name: check.Name,
										status: check.Status,
										output:
											typeof check.Output === "string"
												? truncateText(check.Output, 1000)
												: check.Output,
									}
								: check,
						),
					};
				}),
			};
		}
		case "list_kv": {
			const prefix = optionalTrimmedString(args.prefix) ?? "";
			const path = prefix ? `/v1/kv/${encodePathKey(prefix)}` : "/v1/kv/";
			try {
				const data = await consulGet(conn, endpoint, path, {
					recurse: "true",
					dc,
				});
				const items = Array.isArray(data) ? data : [];
				return {
					prefix,
					keys: items.slice(0, 200).map(mapConsulKv),
				};
			} catch (error) {
				if (error instanceof Error && error.message.includes("HTTP 404")) {
					return { prefix, keys: [] };
				}
				throw error;
			}
		}
		case "get_kv": {
			const key = requireTrimmedString(args.key, "key");
			try {
				const data = await consulGet(
					conn,
					endpoint,
					`/v1/kv/${encodePathKey(key)}`,
					{ dc },
				);
				const item = Array.isArray(data) ? data[0] : data;
				return { key, found: Boolean(item), kv: mapConsulKv(item) };
			} catch (error) {
				if (error instanceof Error && error.message.includes("HTTP 404")) {
					return { key, found: false, kv: null };
				}
				throw error;
			}
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Nacos Open API ── */

function nacosRoot(endpoint: HttpEndpoint): string {
	const parsed = new URL(endpoint.base);
	const pathname = parsed.pathname.replace(/\/+$/, "");
	if (pathname.endsWith("/nacos")) {
		return `${parsed.origin}${pathname}`;
	}
	return `${endpoint.base}/nacos`;
}

async function nacosAccessToken(
	conn: RemoteMcpConnection,
	root: string,
): Promise<string | undefined> {
	if (conn.apiKey?.trim()) return conn.apiKey.trim();
	const username = conn.user?.trim() ?? "";
	const password = conn.password ?? "";
	if (!username && !password) return undefined;
	const response = await fetch(`${root}/v1/auth/login`, {
		method: "POST",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/x-www-form-urlencoded",
		},
		body: new URLSearchParams({ username, password }).toString(),
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(
			`Nacos 登录失败 HTTP ${response.status}: ${text.slice(0, 300)}`,
		);
	}
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("Nacos 登录响应格式错误");
	}
	if (
		!isRecord(data) ||
		typeof data.accessToken !== "string" ||
		!data.accessToken
	) {
		throw new Error("Nacos 登录失败：未返回 accessToken");
	}
	return data.accessToken;
}

function nacosUrl(
	root: string,
	path: string,
	params: Record<string, string | undefined>,
	token?: string,
): string {
	const url = new URL(`${root}${path}`);
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== "") url.searchParams.set(key, value);
	}
	if (token) url.searchParams.set("accessToken", token);
	return url.toString();
}

async function nacosGetJson(url: string): Promise<unknown> {
	return fetchJsonUrl(url);
}

async function runNacosTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const root = nacosRoot(endpoint);
	const token = await nacosAccessToken(conn, root);
	const namespaceId =
		optionalTrimmedString(args.namespace) ?? conn.database?.trim();
	const groupName = optionalTrimmedString(args.group) ?? "DEFAULT_GROUP";
	switch (tool) {
		case "cluster_info": {
			return nacosGetJson(nacosUrl(root, "/v1/ns/operator/metrics", {}, token));
		}
		case "list_namespaces": {
			return nacosGetJson(nacosUrl(root, "/v1/console/namespaces", {}, token));
		}
		case "list_services": {
			const data = await nacosGetJson(
				nacosUrl(
					root,
					"/v1/ns/service/list",
					{
						pageNo: String(clampInt(args.page, 1, 1, 10_000)),
						pageSize: String(clampInt(args.pageSize, 100, 1, 200)),
						namespaceId,
						serviceNameParam: optionalTrimmedString(args.serviceName),
						groupNameParam: optionalTrimmedString(args.group),
					},
					token,
				),
			);
			return data;
		}
		case "describe_service": {
			const serviceName = requireTrimmedString(args.serviceName, "serviceName");
			return nacosGetJson(
				nacosUrl(
					root,
					"/v1/ns/service",
					{
						serviceName,
						namespaceId,
						groupName: optionalTrimmedString(args.group) ?? groupName,
					},
					token,
				),
			);
		}
		case "list_instances": {
			const serviceName = requireTrimmedString(args.serviceName, "serviceName");
			const data = await nacosGetJson(
				nacosUrl(
					root,
					"/v1/ns/instance/list",
					{
						serviceName,
						namespaceId,
						groupName: optionalTrimmedString(args.group) ?? groupName,
					},
					token,
				),
			);
			if (!isRecord(data)) return data;
			const hosts = Array.isArray(data.hosts) ? data.hosts : [];
			return {
				name: data.name,
				hosts: hosts.slice(0, 200).map((host) => {
					if (!isRecord(host)) return host;
					return {
						ip: host.ip,
						port: host.port,
						healthy: host.healthy,
						enabled: host.enabled,
						weight: host.weight,
						clusterName: host.clusterName,
						metadata: host.metadata,
					};
				}),
			};
		}
		case "list_configs": {
			const data = await nacosGetJson(
				nacosUrl(
					root,
					"/v1/cs/configs",
					{
						search: "blur",
						dataId: optionalTrimmedString(args.dataId) ?? "",
						group: optionalTrimmedString(args.group) ?? "",
						pageNo: String(clampInt(args.page, 1, 1, 10_000)),
						pageSize: String(clampInt(args.pageSize, 100, 1, 200)),
						tenant: namespaceId ?? "",
					},
					token,
				),
			);
			if (!isRecord(data)) return data;
			const pageItems = Array.isArray(data.pageItems) ? data.pageItems : [];
			return {
				totalCount: data.totalCount,
				pageNumber: data.pageNumber,
				pagesAvailable: data.pagesAvailable,
				pageItems: pageItems.slice(0, 200).map((item) => {
					if (!isRecord(item)) return item;
					return {
						id: item.id,
						dataId: item.dataId,
						group: item.group,
						appName: item.appName,
						type: item.type,
						tenant: item.tenant,
						contentLength:
							typeof item.content === "string"
								? item.content.length
								: undefined,
					};
				}),
			};
		}
		case "get_config": {
			const dataId = requireTrimmedString(args.dataId, "dataId");
			const group = optionalTrimmedString(args.group) ?? "DEFAULT_GROUP";
			const url = nacosUrl(
				root,
				"/v1/cs/configs",
				{ dataId, group, tenant: namespaceId ?? "" },
				token,
			);
			const content = await fetchTextUrl(url);
			return {
				dataId,
				group,
				content: truncateText(content, 20_000),
				truncated: content.length > 20_000,
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── ZooKeeper 4lw commands ── */

function zookeeperCommand(
	host: string,
	port: number,
	command: string,
): Promise<string> {
	return new Promise((resolve, reject) => {
		const socket = connect({ host, port });
		let data = "";
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (callback: () => void) => {
			if (settled) return;
			settled = true;
			if (timer) clearTimeout(timer);
			socket.destroy();
			callback();
		};
		timer = setTimeout(() => {
			finish(() => reject(new Error("ZooKeeper 连接超时")));
		}, 8000);
		socket.setEncoding("utf8");
		socket.on("connect", () => {
			socket.write(command);
		});
		socket.on("data", (chunk: string) => {
			data += chunk;
			if (data.length > 200_000) {
				finish(() => resolve(data.slice(0, 200_000)));
			}
		});
		socket.on("end", () => {
			finish(() => resolve(data.trim()));
		});
		socket.on("close", () => {
			if (!settled) finish(() => resolve(data.trim()));
		});
		socket.on("error", (error) => {
			finish(() => reject(error));
		});
	});
}

async function runZookeeperTool(
	conn: RemoteMcpConnection,
	tool: string,
): Promise<unknown> {
	const hosts = parseZkHosts(conn);
	const target = hosts[0];
	const commands: Record<string, string> = {
		server_health: "ruok",
		server_status: "srvr",
		server_monitor: "mntr",
		server_conf: "conf",
	};
	const command = commands[tool];
	if (!command) throw new Error(`未知工具: ${tool}`);
	const response = await zookeeperCommand(target.host, target.port, command);
	if (!response) {
		throw new Error("ZooKeeper 未返回数据（可能未开启 4lw 命令白名单）");
	}
	if (tool === "server_health") {
		return { healthy: response === "imok", response };
	}
	if (tool === "server_monitor") {
		const metrics: Record<string, string> = {};
		for (const line of response.split(/\r?\n/)) {
			const [key, value] = line.split("\t");
			if (key && value !== undefined) metrics[key] = value;
		}
		return { metrics };
	}
	return { response };
}

export async function runRegisterConfigTool(
	connection: RemoteMcpConnection,
	tool: string,
	rawArgs: unknown,
): Promise<RemoteToolResponse> {
	try {
		if (!connection || typeof connection !== "object") {
			throw new Error("缺少 connection 参数");
		}
		const type = connection.type as RegisterConfigType;
		if (!REGISTER_CONFIG_TYPES.includes(type)) {
			throw new Error(
				`不支持的注册 / 配置中心类型（${REGISTER_CONFIG_TYPES.join(" / ")}）`,
			);
		}
		const normalized: RemoteMcpConnection = connection.url?.trim()
			? { ...connection, url: normalizeConnectionUrl(connection.url) }
			: connection;
		await validateRegisterConnection(normalized, type);
		if (typeof tool !== "string" || !tool.trim()) {
			throw new Error("缺少 tool 参数");
		}
		const args = parseOptionalObject(rawArgs, "arguments") ?? {};
		const toolName = tool.trim();
		let result: unknown;
		if (type === "zookeeper") {
			result = await runZookeeperTool(normalized, toolName);
		} else {
			const endpoint = resolveHttpEndpoint(normalized, DEFAULT_PORTS[type]);
			if (type === "etcd")
				result = await runEtcdTool(normalized, endpoint, toolName, args);
			else if (type === "nacos")
				result = await runNacosTool(normalized, endpoint, toolName, args);
			else result = await runConsulTool(normalized, endpoint, toolName, args);
		}
		return textResult(result);
	} catch (error) {
		return operationErrorResult(error);
	}
}
