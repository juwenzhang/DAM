import type {
	RemoteEngineMeta,
	RemoteToolInfo,
} from "#/features/projects/shared/remote-types";

export type MqType = "kafka" | "rabbitmq" | "pulsar" | "mqtt";

export const MQ_TYPES: MqType[] = ["kafka", "rabbitmq", "pulsar", "mqtt"];

export const MQ_ENGINES: RemoteEngineMeta[] = [
	{
		key: "kafka",
		label: "Apache Kafka",
		port: "9092",
		scheme: "kafka",
		envKey: "KAFKA_BROKERS",
		urlPlaceholder: "kafka://broker1:9092,broker2:9092",
		hostPlaceholder: "broker1:9092,broker2:9092",
		showDatabase: false,
	},
	{
		key: "rabbitmq",
		label: "RabbitMQ",
		port: "15672",
		scheme: "http",
		secureScheme: "https",
		envKey: "RABBITMQ_MANAGEMENT_URL",
		urlPlaceholder: "http://user:pass@host:15672",
		showDatabase: true,
		databaseLabel: "VHost",
		databasePlaceholder: "/",
	},
	{
		key: "pulsar",
		label: "Apache Pulsar",
		port: "8080",
		scheme: "http",
		secureScheme: "https",
		envKey: "PULSAR_ADMIN_URL",
		urlPlaceholder: "http://host:8080",
		showToken: true,
		showDatabase: false,
	},
	{
		key: "mqtt",
		label: "MQTT",
		port: "1883",
		scheme: "mqtt",
		secureScheme: "mqtts",
		envKey: "MQTT_URL",
		urlPlaceholder: "mqtt://user:pass@host:1883",
		showDatabase: false,
	},
];

function tool(
	name: string,
	description: string,
	descriptionEn: string,
): RemoteToolInfo {
	return { name, description, descriptionEn };
}

export const MQ_TOOLS: Record<MqType, RemoteToolInfo[]> = {
	kafka: [
		tool(
			"cluster_info",
			"查看 Kafka 集群 broker 列表与集群 ID。",
			"Show Kafka cluster brokers and cluster ID.",
		),
		tool(
			"list_topics",
			"列出集群中的 topic 与分区概要（最多 200 个）。",
			"List topics in the cluster with partition summaries (up to 200).",
		),
		tool(
			"describe_topic",
			"查看指定 topic 的分区、leader、副本与 ISR。",
			"Describe a topic's partitions, leaders, replicas, and ISR.",
		),
		tool(
			"list_consumer_groups",
			"列出 consumer group（最多 200 个）。",
			"List consumer groups (up to 200).",
		),
		tool(
			"describe_group",
			"查看指定 consumer group 的状态与成员。",
			"Describe a consumer group's state and members.",
		),
		tool(
			"list_offsets",
			"查看指定 topic 各分区的最新 offset。",
			"Show the latest offsets for each partition of a topic.",
		),
	],
	rabbitmq: [
		tool(
			"broker_info",
			"查看 RabbitMQ 版本、节点与对象统计。",
			"Show RabbitMQ version, node, and object totals.",
		),
		tool("list_vhosts", "列出 vhost。", "List vhosts."),
		tool(
			"list_queues",
			"列出队列及消息堆积、消费者数量等状态。",
			"List queues with message backlog, consumer count, and state.",
		),
		tool(
			"describe_queue",
			"查看指定队列的详细信息。",
			"Describe a queue in detail.",
		),
		tool("list_exchanges", "列出交换机。", "List exchanges."),
		tool(
			"list_bindings",
			"列出队列 / 交换机的绑定关系。",
			"List exchange/queue bindings.",
		),
		tool("list_consumers", "列出队列上的消费者。", "List consumers on queues."),
		tool(
			"list_nodes",
			"列出集群节点与内存 / 运行状态。",
			"List cluster nodes with memory and running status.",
		),
	],
	pulsar: [
		tool(
			"cluster_info",
			"列出 Pulsar 集群或查看指定集群信息。",
			"List Pulsar clusters or inspect a specific cluster.",
		),
		tool("list_tenants", "列出租户。", "List tenants."),
		tool(
			"list_namespaces",
			"列出指定租户下的 namespace。",
			"List namespaces under a tenant.",
		),
		tool(
			"list_topics",
			"列出 namespace 下的 topic。",
			"List topics under a namespace.",
		),
		tool(
			"topic_stats",
			"查看 topic 的消息速率、存储、订阅与生产者概要。",
			"Show topic stats: message rates, storage, subscriptions, and producers.",
		),
		tool(
			"list_subscriptions",
			"列出 topic 的订阅。",
			"List subscriptions on a topic.",
		),
		tool(
			"lookup_topic",
			"查询 topic 所在的 broker。",
			"Look up the broker serving a topic.",
		),
	],
	mqtt: [
		tool(
			"broker_status",
			"连接 MQTT broker 并检查连接状态。",
			"Connect to the MQTT broker and check connection status.",
		),
		tool(
			"sample_messages",
			"订阅 topic filter 一段时间，采样消息内容（只读）。",
			"Subscribe to a topic filter briefly and sample messages (read-only).",
		),
		tool(
			"sys_stats",
			"订阅 $SYS/# 采样 broker 系统统计信息。",
			"Subscribe to $SYS/# and sample broker system stats.",
		),
	],
};
