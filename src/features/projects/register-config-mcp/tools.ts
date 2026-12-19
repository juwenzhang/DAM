import type {
	RemoteEngineMeta,
	RemoteToolInfo,
} from "#/features/projects/shared/remote-types";

export type RegisterConfigType = "etcd" | "zookeeper" | "nacos" | "consul";

export const REGISTER_CONFIG_TYPES: RegisterConfigType[] = [
	"etcd",
	"zookeeper",
	"nacos",
	"consul",
];

export const REGISTER_CONFIG_ENGINES: RemoteEngineMeta[] = [
	{
		key: "etcd",
		label: "etcd",
		port: "2379",
		scheme: "http",
		secureScheme: "https",
		envKey: "ETCD_ENDPOINTS",
		urlPlaceholder: "http://user:pass@host:2379",
		showToken: true,
		showDatabase: false,
	},
	{
		key: "zookeeper",
		label: "ZooKeeper",
		port: "2181",
		scheme: "zookeeper",
		envKey: "ZOOKEEPER_URL",
		urlPlaceholder: "zookeeper://host1:2181,host2:2181",
		hostPlaceholder: "host1:2181,host2:2181",
		showDatabase: false,
	},
	{
		key: "nacos",
		label: "Nacos",
		port: "8848",
		scheme: "http",
		secureScheme: "https",
		envKey: "NACOS_URL",
		urlPlaceholder: "http://host:8848",
		showToken: true,
		showDatabase: true,
		databaseLabel: "Namespace ID",
		databasePlaceholder: "public",
	},
	{
		key: "consul",
		label: "Consul",
		port: "8500",
		scheme: "http",
		secureScheme: "https",
		envKey: "CONSUL_HTTP_ADDR",
		urlPlaceholder: "http://host:8500",
		showToken: true,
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

export const REGISTER_CONFIG_TOOLS: Record<
	RegisterConfigType,
	RemoteToolInfo[]
> = {
	etcd: [
		tool(
			"cluster_status",
			"查看 etcd 版本、leader、dbSize 与 Raft 状态。",
			"Show etcd version, leader, dbSize, and Raft status.",
		),
		tool(
			"list_members",
			"列出 etcd 集群成员及 peer / client 地址。",
			"List etcd cluster members with peer / client URLs.",
		),
		tool(
			"get_key",
			"读取指定 key 的值与 revision 信息。",
			"Get the value and revision info for a key.",
		),
		tool(
			"list_keys",
			"按前缀列出 key（可选 keysOnly，最多 200 条）。",
			"List keys by prefix (optional keysOnly, up to 200).",
		),
	],
	zookeeper: [
		tool(
			"server_health",
			"通过 4lw ruok 检查 ZooKeeper 节点健康状态。",
			"Check ZooKeeper node health via the 4lw ruok command.",
		),
		tool(
			"server_status",
			"通过 4lw srvr 查看节点版本、连接数与时延。",
			"Show node version, connections, and latency via 4lw srvr.",
		),
		tool(
			"server_monitor",
			"通过 4lw mntr 采样 ZooKeeper 监控指标。",
			"Sample ZooKeeper monitoring metrics via 4lw mntr.",
		),
		tool(
			"server_conf",
			"通过 4lw conf 查看节点配置概要。",
			"Show node configuration summary via 4lw conf.",
		),
	],
	nacos: [
		tool(
			"cluster_info",
			"查看 Nacos 服务数、实例数、CPU / 内存等指标。",
			"Show Nacos service/instance counts, CPU, memory, and metrics.",
		),
		tool("list_namespaces", "列出 Nacos namespace。", "List Nacos namespaces."),
		tool(
			"list_services",
			"分页列出指定 namespace 下的服务。",
			"List services under a namespace with pagination.",
		),
		tool(
			"describe_service",
			"查看指定服务的集群数、实例数等详情。",
			"Describe a service's cluster and instance counts.",
		),
		tool(
			"list_instances",
			"列出指定服务的实例与健康状态。",
			"List instances and health status for a service.",
		),
		tool(
			"list_configs",
			"分页列出配置项（不返回完整 content）。",
			"List config entries with pagination (without full content).",
		),
		tool(
			"get_config",
			"按 dataId / group 读取配置内容（只读）。",
			"Read config content by dataId / group (read-only).",
		),
	],
	consul: [
		tool(
			"cluster_status",
			"查看 Consul leader 与 peers 状态。",
			"Show Consul leader and peers status.",
		),
		tool(
			"list_services",
			"列出 Catalog 中注册的服务。",
			"List services registered in the Catalog.",
		),
		tool(
			"service_instances",
			"查看指定服务的注册实例与地址端口。",
			"List registered instances and addresses for a service.",
		),
		tool(
			"service_health",
			"查看指定服务的健康检查结果。",
			"Show health check results for a service.",
		),
		tool(
			"list_kv",
			"按前缀列出 Consul KV（最多 200 条，值解码为 UTF-8）。",
			"List Consul KV by prefix (up to 200, decoded as UTF-8).",
		),
		tool(
			"get_kv",
			"读取指定 Consul KV 的值与索引信息。",
			"Get the value and index info for a Consul KV key.",
		),
	],
};
