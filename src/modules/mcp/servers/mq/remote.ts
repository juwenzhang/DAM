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
	bearerAuthHeader,
	clampInt,
	normalizeConnectionUrl,
	optionalTrimmedString,
	parseOptionalObject,
	requireTrimmedString,
	resolveHttpEndpoint,
} from "@dam/server-kit/security/remote-network";
import { MQ_TYPES, type MqType } from "./tools";

const MQ_SCHEMES: Record<MqType, string[]> = {
	kafka: ["kafka:"],
	rabbitmq: ["http:", "https:"],
	pulsar: ["http:", "https:"],
	mqtt: ["mqtt:", "mqtts:"],
};

function parseHostPort(
	entry: string,
	defaultPort: number,
): { host: string; port: number } {
	const value = entry.trim();
	if (value.startsWith("[")) {
		const end = value.indexOf("]");
		if (end === -1) throw new Error("broker 地址格式错误");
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

function parseKafkaBrokers(conn: RemoteMcpConnection): Array<{
	host: string;
	port: number;
}> {
	let raw = conn.url?.trim();
	if (raw) {
		raw = raw.replace(/^kafka:\/\//i, "").split("?")[0];
		const at = raw.lastIndexOf("@");
		if (at >= 0) raw = raw.slice(at + 1);
	} else {
		raw = conn.host?.trim() ?? "";
	}
	if (!raw) throw new Error("连接地址缺少 Kafka brokers");
	const entries = raw
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	if (entries.length === 0) throw new Error("连接地址缺少 Kafka brokers");
	return entries.map((entry) => parseHostPort(entry, conn.port || 9092));
}

async function validateMqConnection(
	conn: RemoteMcpConnection,
	type: MqType,
): Promise<void> {
	if (type === "kafka") {
		const brokers = parseKafkaBrokers(conn);
		for (const broker of brokers) {
			await assertHostAllowed(broker.host);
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
		if (!MQ_SCHEMES[type].includes(parsed.protocol)) {
			throw new Error(`协议 ${parsed.protocol} 与 MQ 类型 ${type} 不匹配`);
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

/* ── Kafka（kafkajs） ── */

async function runKafkaTool(
	conn: RemoteMcpConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const { Kafka } = await import("kafkajs");
	const brokers = parseKafkaBrokers(conn).map(
		(broker) => `${broker.host}:${broker.port}`,
	);
	const kafka = new Kafka({
		clientId: "dam-mcp",
		brokers,
		ssl: Boolean(conn.ssl),
		...(conn.user?.trim()
			? {
					sasl: {
						mechanism: "plain" as const,
						username: conn.user.trim(),
						password: conn.password ?? "",
					},
				}
			: {}),
		connectionTimeout: 8000,
		requestTimeout: 8000,
		retry: { retries: 0 },
	});
	const admin = kafka.admin();
	await admin.connect().catch(async (error: unknown) => {
		await admin.disconnect().catch(() => {});
		throw error;
	});
	try {
		switch (tool) {
			case "cluster_info": {
				const cluster = await admin.describeCluster();
				return {
					type: "kafka",
					clusterId: cluster.clusterId,
					controller: cluster.controller,
					brokers: cluster.brokers.map((broker) => ({
						nodeId: broker.nodeId,
						host: broker.host,
						port: broker.port,
					})),
				};
			}
			case "list_topics": {
				const metadata = await admin.fetchTopicMetadata();
				return {
					topics: metadata.topics.slice(0, 200).map((topic) => ({
						name: topic.name,
						partitions: topic.partitions.length,
						internal: Boolean((topic as { isInternal?: boolean }).isInternal),
					})),
				};
			}
			case "describe_topic": {
				const topic = requireTrimmedString(args.topic, "topic");
				const metadata = await admin.fetchTopicMetadata({ topics: [topic] });
				const found = metadata.topics.find((item) => item.name === topic);
				if (!found) throw new Error(`topic ${topic} 不存在`);
				return {
					topic,
					partitions: found.partitions.map((partition) => ({
						partition: partition.partitionId,
						leader: partition.leader,
						replicas: partition.replicas,
						isr: partition.isr,
					})),
				};
			}
			case "list_consumer_groups": {
				const result = await admin.listGroups();
				return {
					groups: result.groups.slice(0, 200).map((group) => ({
						groupId: group.groupId,
						protocolType: group.protocolType,
					})),
				};
			}
			case "describe_group": {
				const groupId = requireTrimmedString(args.groupId, "groupId");
				const result = await admin.describeGroups([groupId]);
				const group = result.groups[0];
				if (!group) throw new Error(`consumer group ${groupId} 不存在`);
				return {
					groupId: group.groupId,
					state: group.state,
					protocolType: group.protocolType,
					protocol: group.protocol,
					members: (group.members ?? []).map((member) => ({
						memberId: member.memberId,
						clientId: member.clientId,
						clientHost: member.clientHost,
					})),
				};
			}
			case "list_offsets": {
				const topic = requireTrimmedString(args.topic, "topic");
				const offsets = await admin.fetchTopicOffsets(topic);
				return { topic, offsets };
			}
			default:
				throw new Error(`未知工具: ${tool}`);
		}
	} finally {
		await admin.disconnect().catch(() => {});
	}
}

/* ── RabbitMQ Management REST API ── */

async function rabbitRequest(
	conn: RemoteMcpConnection,
	path: string,
): Promise<unknown> {
	const endpoint = resolveHttpEndpoint(conn, 15672);
	const headers: Record<string, string> = { Accept: "application/json" };
	const password = endpoint.password || conn.apiKey || "";
	if (endpoint.user || password) {
		headers.Authorization = basicAuthHeader(endpoint.user || "guest", password);
	}
	const response = await fetch(`${endpoint.base}${path}`, {
		headers,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`RabbitMQ HTTP ${response.status}: ${text.slice(0, 300)}`);
	}
	return text ? JSON.parse(text) : {};
}

function rabbitVhostPath(
	conn: RemoteMcpConnection,
	args: Record<string, unknown>,
	basePath: string,
): string {
	const vhost = optionalTrimmedString(args.vhost) ?? conn.database?.trim();
	return vhost ? `${basePath}/${encodeURIComponent(vhost)}` : basePath;
}

async function runRabbitTool(
	conn: RemoteMcpConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "broker_info": {
			const overview = (await rabbitRequest(conn, "/api/overview")) as Record<
				string,
				unknown
			>;
			return {
				type: "rabbitmq",
				rabbitmqVersion: overview.rabbitmq_version,
				erlangVersion: overview.erlang_version,
				clusterName: overview.cluster_name,
				node: overview.node,
				objectTotals: overview.object_totals,
				queueTotals: overview.queue_totals,
			};
		}
		case "list_vhosts": {
			const data = (await rabbitRequest(conn, "/api/vhosts")) as Array<
				Record<string, unknown>
			>;
			return {
				vhosts: data.slice(0, 200).map((item) => ({
					name: item.name,
					tracing: item.tracing,
					defaultQueueType: item.default_queue_type,
					messages: item.messages,
					messagesReady: item.messages_ready,
					messagesUnacknowledged: item.messages_unacknowledged,
				})),
			};
		}
		case "list_queues": {
			const data = (await rabbitRequest(
				conn,
				rabbitVhostPath(conn, args, "/api/queues"),
			)) as Array<Record<string, unknown>>;
			return {
				queues: data.slice(0, 200).map((item) => ({
					name: item.name,
					vhost: item.vhost,
					state: item.state,
					type: item.type,
					durable: item.durable,
					autoDelete: item.auto_delete,
					consumers: item.consumers,
					messages: item.messages,
					messagesReady: item.messages_ready,
					messagesUnacknowledged: item.messages_unacknowledged,
				})),
			};
		}
		case "describe_queue": {
			const name = requireTrimmedString(args.name, "name");
			const vhost =
				optionalTrimmedString(args.vhost) ?? conn.database?.trim() ?? "/";
			const data = (await rabbitRequest(
				conn,
				`/api/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`,
			)) as Record<string, unknown>;
			return {
				queue: {
					name: data.name,
					vhost: data.vhost,
					state: data.state,
					type: data.type,
					durable: data.durable,
					autoDelete: data.auto_delete,
					consumers: data.consumers,
					messages: data.messages,
					messagesReady: data.messages_ready,
					messagesUnacknowledged: data.messages_unacknowledged,
					arguments: data.arguments,
				},
			};
		}
		case "list_exchanges": {
			const data = (await rabbitRequest(
				conn,
				rabbitVhostPath(conn, args, "/api/exchanges"),
			)) as Array<Record<string, unknown>>;
			return {
				exchanges: data.slice(0, 200).map((item) => ({
					name: item.name,
					vhost: item.vhost,
					type: item.type,
					durable: item.durable,
					autoDelete: item.auto_delete,
					internal: item.internal,
				})),
			};
		}
		case "list_bindings": {
			const data = (await rabbitRequest(
				conn,
				rabbitVhostPath(conn, args, "/api/bindings"),
			)) as Array<Record<string, unknown>>;
			return {
				bindings: data.slice(0, 200).map((item) => ({
					source: item.source_name,
					vhost: item.vhost,
					destination: item.destination_name,
					destinationType: item.destination_type,
					routingKey: item.routing_key,
					arguments: item.arguments,
				})),
			};
		}
		case "list_consumers": {
			const data = (await rabbitRequest(
				conn,
				rabbitVhostPath(conn, args, "/api/consumers"),
			)) as Array<Record<string, unknown>>;
			return {
				consumers: data.slice(0, 200).map((item) => ({
					consumerTag: item.consumer_tag,
					vhost: item.vhost,
					queue: (item.queue as { name?: string } | undefined)?.name,
					ackRequired: item.ack_required,
					prefetchCount: item.prefetch_count,
					channelDetails: item.channel_details,
				})),
			};
		}
		case "list_nodes": {
			const data = (await rabbitRequest(conn, "/api/nodes")) as Array<
				Record<string, unknown>
			>;
			return {
				nodes: data.slice(0, 100).map((item) => ({
					name: item.name,
					type: item.type,
					running: item.running,
					uptime: item.uptime,
					memUsed: item.mem_used,
					memLimit: item.mem_limit,
					processors: item.processors,
				})),
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Apache Pulsar Admin REST API ── */

async function pulsarRequest(
	conn: RemoteMcpConnection,
	path: string,
): Promise<unknown> {
	const endpoint = resolveHttpEndpoint(conn, 8080);
	const headers: Record<string, string> = { Accept: "application/json" };
	if (conn.apiKey?.trim()) {
		headers.Authorization = bearerAuthHeader(conn.apiKey.trim());
	} else if (endpoint.user || endpoint.password) {
		headers.Authorization = basicAuthHeader(endpoint.user, endpoint.password);
	}
	const response = await fetch(`${endpoint.base}${path}`, {
		headers,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`Pulsar HTTP ${response.status}: ${text.slice(0, 300)}`);
	}
	if (!text) return {};
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

function parsePulsarTopic(args: Record<string, unknown>): {
	domain: string;
	tenant: string;
	namespace: string;
	topic: string;
} {
	const raw = requireTrimmedString(args.topic, "topic");
	let domain = "persistent";
	let rest = raw;
	const match = raw.match(/^(persistent|non-persistent):\/\/(.+)$/);
	if (match) {
		domain = match[1];
		rest = match[2];
	}
	const parts = rest.split("/").filter(Boolean);
	if (parts.length >= 3) {
		return {
			domain,
			tenant: parts[0],
			namespace: parts[1],
			topic: parts.slice(2).join("/"),
		};
	}
	const tenant = optionalTrimmedString(args.tenant);
	const namespace = optionalTrimmedString(args.namespace);
	if (!tenant || !namespace) {
		throw new Error(
			"topic 请使用 persistent://tenant/namespace/topic 格式，或同时提供 tenant / namespace 参数",
		);
	}
	return {
		domain,
		tenant,
		namespace,
		topic: parts[parts.length - 1] ?? raw,
	};
}

function pulsarTopicPath(parsed: {
	domain: string;
	tenant: string;
	namespace: string;
	topic: string;
}): string {
	return `/admin/v2/${parsed.domain}/${encodeURIComponent(parsed.tenant)}/${encodeURIComponent(parsed.namespace)}/${encodeURIComponent(parsed.topic)}`;
}

async function runPulsarTool(
	conn: RemoteMcpConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "cluster_info": {
			const cluster = optionalTrimmedString(args.cluster);
			if (cluster) {
				const [config, brokers] = await Promise.all([
					pulsarRequest(
						conn,
						`/admin/v2/clusters/${encodeURIComponent(cluster)}`,
					),
					pulsarRequest(
						conn,
						`/admin/v2/brokers/${encodeURIComponent(cluster)}`,
					).catch(() => null),
				]);
				return { cluster: config, brokers };
			}
			return { clusters: await pulsarRequest(conn, "/admin/v2/clusters") };
		}
		case "list_tenants": {
			return { tenants: await pulsarRequest(conn, "/admin/v2/tenants") };
		}
		case "list_namespaces": {
			const tenant = requireTrimmedString(args.tenant, "tenant");
			return {
				tenant,
				namespaces: await pulsarRequest(
					conn,
					`/admin/v2/namespaces/${encodeURIComponent(tenant)}`,
				),
			};
		}
		case "list_topics": {
			const tenant = requireTrimmedString(args.tenant, "tenant");
			const namespace = requireTrimmedString(args.namespace, "namespace");
			const domain =
				optionalTrimmedString(args.domain) === "non-persistent"
					? "non-persistent"
					: "persistent";
			return {
				domain,
				tenant,
				namespace,
				topics: await pulsarRequest(
					conn,
					`/admin/v2/${domain}/${encodeURIComponent(tenant)}/${encodeURIComponent(namespace)}`,
				),
			};
		}
		case "topic_stats": {
			const parsed = parsePulsarTopic(args);
			const stats = (await pulsarRequest(
				conn,
				`${pulsarTopicPath(parsed)}/stats`,
			)) as Record<string, unknown>;
			const subscriptions =
				typeof stats.subscriptions === "object" && stats.subscriptions !== null
					? Object.keys(stats.subscriptions as Record<string, unknown>)
					: [];
			return {
				topic: `${parsed.domain}://${parsed.tenant}/${parsed.namespace}/${parsed.topic}`,
				msgInRate: stats.msgInRate,
				msgOutRate: stats.msgOutRate,
				storageSize: stats.storageSize,
				backlogSize: stats.backlogSize,
				msgBacklog: stats.msgBacklog,
				subscriptions,
			};
		}
		case "list_subscriptions": {
			const parsed = parsePulsarTopic(args);
			return {
				topic: `${parsed.domain}://${parsed.tenant}/${parsed.namespace}/${parsed.topic}`,
				subscriptions: await pulsarRequest(
					conn,
					`${pulsarTopicPath(parsed)}/subscriptions`,
				),
			};
		}
		case "lookup_topic": {
			const parsed = parsePulsarTopic(args);
			return {
				topic: `${parsed.domain}://${parsed.tenant}/${parsed.namespace}/${parsed.topic}`,
				broker: await pulsarRequest(conn, `${pulsarTopicPath(parsed)}/lookup`),
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── MQTT（mqtt 客户端） ── */

function buildMqttUrl(conn: RemoteMcpConnection): string {
	if (conn.url?.trim()) return conn.url.trim();
	const host = conn.host?.trim();
	if (!host) throw new Error("连接地址缺少 host");
	const scheme = conn.ssl ? "mqtts" : "mqtt";
	const user = conn.user?.trim();
	const pass = conn.password || "";
	const auth =
		user || pass
			? `${encodeURIComponent(user || "")}:${encodeURIComponent(pass)}@`
			: "";
	return `${scheme}://${auth}${host}:${conn.port || 1883}`;
}

async function withMqttClient<T>(
	conn: RemoteMcpConnection,
	fn: (client: import("mqtt").MqttClient) => Promise<T>,
): Promise<T> {
	const mqtt = await import("mqtt");
	const client = mqtt.connect(buildMqttUrl(conn), {
		clientId: `dam-mcp-${Math.random().toString(16).slice(2, 10)}`,
		connectTimeout: 8000,
		reconnectPeriod: 0,
		clean: true,
		protocolVersion: 4,
		username: conn.user?.trim() || undefined,
		password: conn.password || undefined,
	});
	try {
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(() => {
				reject(new Error("MQTT 连接超时"));
			}, 8500);
			const cleanup = () => {
				clearTimeout(timer);
				client.removeListener("connect", onConnect);
				client.removeListener("error", onError);
			};
			const onConnect = () => {
				cleanup();
				resolve();
			};
			const onError = (error: Error) => {
				cleanup();
				reject(error);
			};
			client.once("connect", onConnect);
			client.once("error", onError);
		});
		return await fn(client);
	} finally {
		client.end(true);
	}
}

async function collectMqttMessages(
	conn: RemoteMcpConnection,
	filter: string,
	durationMs: number,
	limit: number,
): Promise<Array<Record<string, unknown>>> {
	return withMqttClient(
		conn,
		(client) =>
			new Promise((resolve, reject) => {
				const messages: Array<Record<string, unknown>> = [];
				let settled = false;
				const finish = () => {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					client.removeListener("message", onMessage);
					resolve(messages);
				};
				const onMessage = (
					topic: string,
					payload: Buffer,
					packet: { qos?: number; retain?: boolean },
				) => {
					let text = payload.toString("utf8");
					if (text.length > 5000) text = `${text.slice(0, 5000)}…`;
					messages.push({
						topic,
						payload: text,
						qos: packet.qos,
						retain: packet.retain,
					});
					if (messages.length >= limit) finish();
				};
				const timer = setTimeout(finish, durationMs);
				client.on("message", onMessage);
				client.once("error", (error: Error) => {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					reject(error);
				});
				client.subscribe(filter, { qos: 0 }, (error) => {
					if (error) {
						settled = true;
						clearTimeout(timer);
						reject(error);
					}
				});
			}),
	);
}

async function runMqttTool(
	conn: RemoteMcpConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "broker_status": {
			return withMqttClient(conn, async (client) => ({
				type: "mqtt",
				connected: client.connected,
				reconnecting: client.reconnecting,
			}));
		}
		case "sample_messages": {
			const topic =
				optionalTrimmedString(args.topic) ?? optionalTrimmedString(args.filter);
			if (!topic) throw new Error("缺少参数 topic");
			const durationMs = clampInt(args.durationMs, 1500, 100, 5000);
			const limit = clampInt(args.limit, 20, 1, 100);
			const messages = await collectMqttMessages(
				conn,
				topic,
				durationMs,
				limit,
			);
			return { topic, durationMs, count: messages.length, messages };
		}
		case "sys_stats": {
			const durationMs = clampInt(args.durationMs, 2000, 100, 5000);
			const limit = clampInt(args.limit, 50, 1, 100);
			const messages = await collectMqttMessages(
				conn,
				"$SYS/#",
				durationMs,
				limit,
			);
			return { filter: "$SYS/#", durationMs, count: messages.length, messages };
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

export async function runMqTool(
	connection: RemoteMcpConnection,
	tool: string,
	rawArgs: unknown,
): Promise<RemoteToolResponse> {
	try {
		if (!connection || typeof connection !== "object") {
			throw new Error("缺少 connection 参数");
		}
		const type = connection.type as MqType;
		if (!MQ_TYPES.includes(type)) {
			throw new Error(`不支持的 MQ 类型（${MQ_TYPES.join(" / ")}）`);
		}
		const normalized: RemoteMcpConnection = connection.url?.trim()
			? { ...connection, url: normalizeConnectionUrl(connection.url) }
			: connection;
		await validateMqConnection(normalized, type);
		if (typeof tool !== "string" || !tool.trim()) {
			throw new Error("缺少 tool 参数");
		}
		const args = parseOptionalObject(rawArgs, "arguments") ?? {};
		const toolName = tool.trim();
		let result: unknown;
		if (type === "kafka")
			result = await runKafkaTool(normalized, toolName, args);
		else if (type === "rabbitmq")
			result = await runRabbitTool(normalized, toolName, args);
		else if (type === "pulsar")
			result = await runPulsarTool(normalized, toolName, args);
		else result = await runMqttTool(normalized, toolName, args);
		return textResult(result);
	} catch (error) {
		return operationErrorResult(error);
	}
}
