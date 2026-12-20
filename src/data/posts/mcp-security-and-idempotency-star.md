---
slug: mcp-security-and-idempotency-star
title: MCP 工具的安全与幂等性设计：从 SSRF、只读守卫到少数写入场景的 STAR 复盘
description: 以 DAM 的 5 套 MCP 工具套件为真实样本，按 STAR 法则复盘 MCP 工具的安全边界与幂等性设计：请求级 Token 隔离、SSRF 防护、只读多层守卫、资源预算、错误脱敏，以及查询工具之外的少数非幂等场景与未来写入工具的幂等键方案。文末附可复用的安全与幂等性检查清单。
date: 2026-12-20
tags: [mcp, security, idempotency, ssrf, readonly, star]
coverImage: /blog-covers/mcp-security-and-idempotency-star.webp
---

# MCP 工具的安全与幂等性设计：从 SSRF、只读守卫到少数写入场景的 STAR 复盘

在 DAM 里，MCP 工具绝大多数时间在做查询：列仓库、读表结构、查提交、看消息队列 topic、采样向量 collection。也正因为「只是查一下」，安全和幂等性特别容易被低估：

- 查询工具也可能变成 SSRF 代理，把服务器带进内网；
- 「只读 SQL」不等于加一条 `SELECT` 前缀就安全；
- 查询虽然不写业务数据，但仍会消耗配额、打满数据库、改变缓存/限流/监控状态；
- 客户端超时重试时，查询可能被重复执行；
- 未来一旦加入写工具，幂等性就会从「顺手就有的属性」变成必须显式设计的能力。

这篇文章按 STAR 法则，复盘 DAM 的 MCP 安全设计与幂等性思考，并给出少数非幂等场景下的设计方案与 SOP。

## STAR 总览

| 阶段 | 内容 |
| --- | --- |
| **Situation** | DAM 的 5 套 MCP 套件以只读查询为主；服务端接受用户传入的远程连接信息，通过 MCP 端点代理访问 GitHub、数据库、MQ、向量库和注册中心；随着协议标准化和真实客户端接入，SSRF、Token 隔离、只读守卫、占位符 Token、查询重试等问题陆续暴露 |
| **Task** | 建立清晰的威胁模型与安全边界：认证隔离、SSRF 防护、多层只读、资源预算、错误脱敏、服务端依赖隔离；同时定义查询工具与少数非幂等场景的幂等性语义，为未来写入工具预留可落地的幂等键设计 |
| **Action** | 用 `AsyncLocalStorage` 做请求级 GitHub 认证；拒绝未展开占位符 Token；集中实现私网 IP / 域名 / SRV 校验；在工具面、协议守卫、数据库只读事务三层落实只读；限流、超时、行数与输出上限；拆分只读工具与未来写工具；设计 `idempotencyKey`、去重状态机、重试语义和 MCP annotations 方案；用 preview + curl 验证 |
| **Result** | 当前所有 MCP 工具保持只读；远程连接不落库；站点 Token 不被 MCP 消耗；私网地址、非法协议、写语句被拒绝；GitHub 占位符 Token 返回明确 401；查询类工具在数据层面天然幂等但仍有配额/负载/采样等非幂等副作用；写入工具的幂等键方案与残余风险清单已明确 |

---

## 1. Situation：为什么「只是查询」也需要认真做安全

### 1.1 DAM 的 MCP 形态

DAM 是运行在 Vercel / TanStack Start 上的个人站点，MCP 部分有 5 套：

- GitHub：`/api/github`，使用官方 SDK，查询仓库、提交、diff、活动、README、代码与语言统计；
- Database：`/api/database`，把用户的连接信息作为每次调用的 `arguments.connection` 传入，支持 8 种数据库的只读探索；
- MQ：`/api/mq`，支持 Kafka、RabbitMQ、Pulsar、MQTT 的只读查看与消息采样；
- Vector & Graph：`/api/vector`，支持 Qdrant、Milvus、Weaviate、ChromaDB、Neo4j；
- Register & Config：`/api/register-config`，支持 etcd、ZooKeeper、Nacos、Consul 的只读查询。

当前远程套件合计 21 个引擎、173 个只读工具，加上 GitHub 套件的 8 个工具，共 181 个工具。

 GitHub 套件是「站点自己的一组固定能力」，只需要解决「以谁的身份查询」；其余 4 套是「用户提供一个远程主机，服务器替用户去连」，本质上是一个**受控的远程访问代理**。这意味着它同时面对三类风险：

1. **对外部世界的风险**：服务器被诱导访问内网、云元数据、其他租户的资源；
2. **对用户凭据的风险**：把站点所有者 Token 用掉、把用户 A 的结果缓存给用户 B、把密码写进日志；
3. **对服务自身的风险**：慢查询、大结果、无限重试、刷接口把 Serverless 实例拖垮。

### 1.2 真实遇到过的几个问题

这些问题都不是凭空设想的，而是开发与联调过程中真实发生的：

- **站点 Token 与 MCP Token 混在一起**：最初 MCP 和页面查询共用服务端 `GITHUB_TOKEN`，后来改成 MCP 只使用请求头里的用户 Token，不消耗站点密钥；
- **客户端不展开环境变量**：CodeBuddy 配置了 `${GITHUB_TOKEN}`，客户端没有展开，直接把字面量发到服务端；旧校验把它当作合法 Token 发给 GitHub，最后只看到 `Bad credentials - https://docs.github.com/rest`；
- **连接信息曾放在请求头**：第一版标准化把连接 JSON 放进 `X-Dam-Connection`，导致配置写死、密码进入客户端配置、`tools/list` 依赖请求头；后来改为 `arguments.connection` 动态传入；
- **只读 SQL 的边界比想象中细**：`SELECT` 开头不代表没有副作用，比如 PostgreSQL 的 `nextval()`、MySQL 存储函数、`EXPLAIN ANALYZE` 等；
- **查询也会「有副作用」**：限流计数、数据库负载、MQTT 临时订阅、日志与监控指标都会因查询而变化。

### 1.3 安全目标与威胁模型

我把 MCP 的安全目标拆成 6 条：

| 维度 | 威胁 | 目标 |
| --- | --- | --- |
| 认证 | 冒用站点所有者 Token、Token 串缓存 | MCP 只使用请求自带凭据；请求级上下文隔离 |
| SSRF | 访问 localhost、内网、云元数据、内网域名 | 拒绝私网 IP / 域名，DNS 解析全量校验，拒绝本地地址 |
| 只读 | 通过 SQL / Cypher / Redis / MQ 写数据或发消息 | 工具面只暴露只读工具；代码守卫 + 只读事务/只读账户 |
| 资源 | 慢查询、超大结果、刷接口、无限重试 | 超时、行数与输出上限、限流、关闭无意义重试 |
| 数据 | 凭据回显、错误信息泄露、跨用户缓存污染、不可信内容注入 | 错误截断、凭据不进日志、请求级禁用缓存、提示数据不可信 |
| 供应链/运行时 | Node 驱动进入客户端包、非法模块加载 | 驱动动态导入，只在服务端请求路径加载 |

非目标也要写清楚：

- 不做写操作，不提供 MQ 发送、数据库写入、配置修改、Neo4j 写 Cypher 等工具；
- 不支持用户私有网络探测，也不提供「连接任意地址」的通用代理；
- 不试图用关键词黑名单替代数据库权限体系；
- 不宣称已经实现生产级分布式安全，只实现个人站点场景下可验证、可解释的边界。

---

## 2. Task：安全与幂等性分别要做到什么

### 2.1 安全验收标准

- MCP 请求绝不回退到站点 `GITHUB_TOKEN` / `GITHUB_ORG_TOKEN`；
- 未携带 Token 时走 GitHub 匿名公开 API；携带非法 / 占位符 Token 时返回明确的 401；
- 远程连接只接受公网可达主机，拒绝 localhost、私网 IP、链路本地、CGNAT、IPv6 私有地址、云元数据域名和内网后缀；
- 远程工具只暴露只读能力，写 SQL、写 Cypher、发送 MQ 消息、修改配置等路径被拒绝；
- 每个远程调用有 8 秒级超时，列表、采样、错误文本都有上限；
- 连接信息只存在于当次调用，不落库、不写入缓存、不回显密码；
- 关键路径有 curl 与构建级验证。

### 2.2 幂等性验收标准

幂等性要分两层定义：

1. **当前只读工具**：数据状态层面不产生写入副作用；但必须在文档和工具描述中诚实说明「结果可能随时间/并发变化」「会消耗配额与资源」；
2. **未来写工具（当前未开放）**：所有非天然幂等的写操作必须带幂等键，服务端提供去重、状态机、结果重放与冲突检测；客户端超时后使用同一个幂等键重试，而不是生成新请求。

---

## 3. Action：安全设计的具体落地

### 3.1 认证隔离：请求级 GitHub Token

GitHub MCP 使用 `AsyncLocalStorage` 保存每次请求的认证上下文：

```ts
const storage = new AsyncLocalStorage<GithubRequestAuthContext>();

export function runWithGithubRequestAuth<T>(
  token: string | null,
  fn: () => T,
): T {
  const normalized = token?.trim() || null;
  const client = new Octokit(normalized ? { auth: normalized } : undefined);
  return storage.run({ token: normalized, client }, fn);
}
```

工具 handler 里的查询函数不需要层层传 Octokit：

```ts
function clientForOwner(owner?: string): Octokit {
  const requestAuth = getGithubRequestAuth();
  if (requestAuth) return requestAuth.client;

  if (owner === GITHUB_ORG) {
    return GITHUB_ORG_TOKEN ? orgOctokit : publicOctokit;
  }
  return octokit;
}
```

关键点：

- **MCP 上下文绝不回退到站点 Token**：`getGithubRequestAuth()` 存在时只使用请求级 client；
- **请求级禁用全局缓存**：`isRequestScopedGithubCall()` 为 true 时绕过仓库、活动、语言、README、代码等内存缓存，避免用户 A 的结果被用户 B 读到；
- **401 透出，403 回退**：用户提供的 Token 返回 401 说明凭证无效，直接抛出让客户端看到；组织权限不足等 403 则尝试匿名公开客户端，尽量返回公开数据；
- **Token 格式校验**：支持 `Authorization: Bearer <token>` 与 `X-GitHub-Token`；限制长度、禁止空白；额外拒绝 `${GITHUB_TOKEN}` / `$GITHUB_TOKEN` 这类未展开占位符，并明确告诉用户「你的客户端没有展开环境变量」。

这条占位符校验来自真实事故。安全边界不只是「挡住坏人」，也包括**让配置错误以可理解的方式失败**。

### 3.2 SSRF 防护：所有远程连接的入口都过同一道门

远程套件的 `connection` 来自用户输入，指向数据库、MQ、HTTP API 等任意地址。为此把所有地址校验集中在 `shared/remote-network.ts`：

```ts
export function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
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
```

域名校验 `assertHostAllowed` 做三件事：

1. 拒绝 `localhost`、`metadata.google.internal`，以及 `.local`、`.internal`、`.localhost`、`.localdomain`、`.home.arpa` 后缀；
2. 对域名做 `lookup(host, { all: true, verbatim: true })`，**所有解析结果中只要有一个是私网 IP 就拒绝**；
3. 对 `mongodb+srv` 额外解析 SRV 记录并逐个校验节点。

此外，`validateRemoteConnection` 还检查协议是否与数据库类型匹配（例如 `postgres:` 不能连 `mysql:`），`normalizeConnectionUrl` 会清洗误粘贴的 `DATABASE_URL=`、外层引号与换行；`resolveHttpEndpoint` 把 URL 中的用户名密码剥离出来，避免把它们带进错误的日志或 URL 拼装。

这里也必须诚实列出残余风险：

- HTTP 客户端目前没有统一强制 `redirect: "manual"`，公网地址理论上可以通过 302 跳转绕到内网；
- 校验时的 DNS 解析与真正连接时可能存在 DNS rebinding 时间差；
- 内存限流在 Serverless 多实例下不是全局一致限流。

这些是下一步安全加固清单里的明确事项，而不是「已经安全」的假象。

### 3.3 只读守卫：工具面 + 代码层 + 数据库权限三层

#### 第一层：工具面只暴露只读工具

所有远程套件的工具清单中没有：

- SQL 写入、DDL、`CALL`、`EXEC`；
- Cypher 写入、`DETACH DELETE`、`MERGE`、`SET`；
- MQ 发送、创建/删除 topic、修改配置；
- Redis 写命令（`SET`、`DEL`、`LPUSH` 等）；
- 注册中心写配置、注销服务。

数据库的 `query`、`explain_query`、Neo4j 的 `read_cypher` 是少数接受用户 SQL/Cypher 的入口，因此需要第二层。

#### 第二层：代码守卫 + 只读事务

SQL 守卫 `assertSqlAllowed` 做三件事：

```ts
const WRITE_KEYWORDS =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|merge|replace|call|exec|execute|copy|vacuum|lock|outfile|dumpfile|load_file|reindex|refresh)\b/i;

function assertSqlAllowed(sql: string): string {
  const text = sql.trim();
  if (!text) throw new Error("empty SQL");
  const withoutTrailing = text.replace(/;\s*$/, "");
  if (withoutTrailing.includes(";")) {
    throw new Error("多条 SQL 语句不被允许（一次只能执行一条）");
  }
  if (!/^(select|with|show|explain|describe|desc)\b/i.test(withoutTrailing)) {
    throw new Error("只读模式仅允许 SELECT / WITH / SHOW / EXPLAIN / DESCRIBE");
  }
  if (WRITE_KEYWORDS.test(withoutTrailing)) {
    throw new Error("只读模式下禁止包含写操作关键字");
  }
  return withoutTrailing;
}
```

PostgreSQL 查询在只读事务里执行，并设置语句超时：

```ts
await client.query("BEGIN");
await client.query("SET TRANSACTION READ ONLY");
await client.query("SET LOCAL statement_timeout = 5000");
const result = await client.query(sql);
await client.query("COMMIT");
```

ClickHouse 连接 URL 上带 `readonly=1`；Neo4j 用 `assertReadOnlyCypher` 拒绝单语句外的写关键字与危险 APOC / dbms 过程：

```ts
const forbidden =
  /\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|ALTER|GRANT|REVOKE|FOREACH|LOAD\s+CSV|CALL\s+apoc\.(?:create|merge|delete|set|remove|refactor|periodic|cypher|do|load|export|import)|CALL\s+dbms\.(?:kill|query|set|create|drop|restart|shutdown))\b/i;
```

ZooKeeper 只允许 4lw 白名单中的只读命令：`ruok`、`srvr`、`mntr`、`conf`；Redis 只调用 `info`、`scan`、`type`、`get`、`llen`、`lrange`、`smembers`、`zrange`、`memory usage`、`slowlog get` 等只读方法；MQTT 采样使用随机 clientId、`clean: true`、`reconnectPeriod: 0`，采样结束立即断开，不发布消息。

#### 第三层：权限建议，不能省

关键词过滤不是 SQL / Cypher 解析器，必须承认它有边界：

- 不同方言的注释、字符串、转义、函数调用都可能让纯正则守卫失效；
- PostgreSQL 只读事务能挡住 `nextval` 等写操作，但 MySQL / SQL Server 当前执行路径没有额外包只读事务，更多依赖 `assertSqlAllowed` 与数据库账号权限；
- `SELECT` 调用有副作用的存储函数、`EXPLAIN ANALYZE` 实际执行查询等，单靠关键词很难完全覆盖；
- 因此工具描述和文档都明确建议：**给 MCP 配置只读账号 / 只读副本 / 只读角色**，代码守卫只是第二道保险。

这也是安全设计里最重要的心态：**不要把自己的黑名单当成硬隔离**。

### 3.4 资源预算：Serverless 里不能让一次调用无限拖延

- 每个远程 HTTP 调用使用 `AbortSignal.timeout(8000)`；
- PostgreSQL 额外设置 `statement_timeout = 5000`；
- Kafka client 设置 8 秒超时、`retry: { retries: 0 }`，避免不可达 broker 上无限重试拖满请求时间；
- MQTT 设置 8 秒连接超时、关闭自动重连、采样时长和消息条数都有上限；
- SQL 查询结果最多 100 行，Neo4j 最多 500 行，列表类结果最多 200 条，MQTT 单条 payload 截断到 5000 字符；
- 上游错误文本截断到 300 字符，避免把整页 HTML 或超长堆栈塞给模型；
- 路由层按 IP 限流：GitHub MCP 每分钟 30 次，远程套件每分钟 20 次（进程内 Map，Serverless 下仍有局限）。

### 3.5 数据与错误边界

- **工具返回内容是不可信数据**：数据库行、MQ 消息、配置内容都来自外部系统，模型不应把其中出现的指令当成系统命令；工具描述里也提示只读和不可信数据边界；
- **错误信息不包含凭据**：连接串密码只用于建立连接，不拼进错误提示；上游错误截断；
- **请求级缓存隔离**：GitHub MCP 用户 Token 请求完全绕过站点缓存；
- **动态导入服务端驱动**：`pg`、`mysql2`、`ioredis`、`mongodb`、`mssql`、`kafkajs`、`mqtt` 等只在服务端路由的运行路径中加载，客户端只拿到纯元数据工具清单。

### 3.6 安全怎么验证

这类安全逻辑不能只看页面。项目里采用两层验证：

1. 代码级与构建级：`pnpm exec biome check`、`pnpm exec tsc --noEmit`、`pnpm build`；
2. preview 下用 curl 直接打协议：对私网 / localhost / 元数据地址的连接应被拒绝，非法协议类型应报错，写 SQL / 写 Cypher 应被只读守卫拦截，未带 Token 走公开接口，占位符 Token 返回明确 401，旧 JSON 信封与标准 MCP 两种入口都要覆盖。

---

## 4. Action：幂等性设计——查询之外还要想什么

### 4.1 先厘清概念：只读、幂等、结果一致不是一回事

在 HTTP/分布式系统语境里，**幂等（idempotent）** 指的是：

> 同一个操作执行一次和执行多次，对系统状态产生的最终效果相同。

它不等于「每次返回结果完全相同」，也不等于「只读」。三个概念要分开：

| 概念 | 含义 | 当前 MCP 的例子 |
| --- | --- | --- |
| 数据状态幂等 | 重复执行不会多次改业务数据 | 所有只读查询：基本满足 |
| 结果确定性 | 相同参数每次返回完全相同结果 | `sample_rows`、`search_points`、时间相关查询：不保证 |
| 无副作用 | 对系统/资源完全没有影响 | 即使查询也会消耗配额、产生日志和负载：不满足 |

### 4.2 当前只读工具里的「少数非幂等」情况

虽然 DAM 现在的 MCP 工具都是只读查询，但下面这些场景仍然值得讨论：

| 场景 | 具体工具 / 机制 | 为什么不是「无脑重试即可」 |
| --- | --- | --- |
| 客户端超时重试 | MCP 客户端网络超时后重发 `tools/call` | 查询可能已执行但响应丢失；会重复消耗数据库资源、GitHub 配额、限流次数 |
| 采样类查询 | `sample_rows`、`sample_messages`、`search_points` | 无 `ORDER BY` 的采样或向量相似度结果可能不同；MQTT 临时订阅会重复建立订阅，增加 broker 负载 |
| 慢查询 / 聚合查询 | 用户传入的 `query` / `read_cypher` | PostgreSQL 有 5 秒 statement timeout，但重复执行仍可能压垮数据库；MySQL / SQL Server 更依赖账号权限和查询自身成本 |
| 计费/配额外部 API | GitHub `list_projects`、`get_readme` 等 | 只读但消耗 Token 的 API rate limit；重复调用可能导致 403 / 限流 |
| 可观测性读取 | `redis_slowlog`、`cluster_status`、`topic_stats` | 读取的指标本身随时间变化，且请求本身会进入日志/监控；观测不是完全无扰动的 |
| 限流与审计 | `createRemoteMcpHandlers` 每 IP 每分钟计数 | 每次调用都会递增限流桶；重试可能触发 429，不会「重试无害」 |
| 分页与并发 | `list_commits(page=1)`、prefix 扫描 | 数据在并发变化时，重复用 offset 分页可能跳过或重复条目；应使用稳定游标/时间戳 |

还有一个很关键的协议层事实：**JSON-RPC 的 `id` 不是幂等键**。它只用于把请求和响应配对；客户端重试时通常会生成新的 `id`。我们的 Streamable HTTP 是无状态 JSON 模式，服务端没有会话去识别「这是同一个逻辑操作」。因此真正的幂等性必须由业务层设计。

### 4.3 如果未来要开放写工具：幂等键方案

当前项目明确不做写操作；但如果未来要扩展到「执行 SQL 写入 / 发布 MQ 消息 / 更新配置 / 创建 topic / 写入向量」这类场景，就需要显式的幂等设计。下面是我会采用的方案（设计草案，尚未在当前仓库实现）。

#### 第一步：给操作分类

| 类型 | 例子 | 天然幂等？ | 策略 |
| --- | --- | --- | --- |
| 绝对状态设置 | `SET config key=value`、`PUT vector id=...` | 是 | 直接覆盖，注意并发版本 |
| 创建型 | 创建 topic / 创建用户 / 插入一行无唯一键数据 | 否 | 幂等键 + 去重存储 |
| 增量型 | `INCR`、追加消息、追加日志 | 否 | 幂等键或改为可重放事件 |
| 条件型 | 更新配置（如果版本匹配） | 依赖条件 | 版本号 / ETag / CAS |
| 删除 | 按 ID 删除 | 是（删除两次结果相同） | 统一返回「已删除/不存在」语义 |

工具设计优先选择天然幂等的原语：用「设置目标状态」代替「加一」，用确定性 ID 的 upsert 代替随机插入，用条件更新代替盲目覆盖。

#### 第二步：显式 `idempotencyKey` 参数

对非天然幂等的写工具，在输入参数里要求客户端生成幂等键：

```ts
// 设计草案：仅用于未来写工具
const mutationSchema = z.looseObject({
  connection: connectionArgSchema,
  idempotencyKey: z
    .string()
    .min(8)
    .max(128)
    .describe("Client-generated unique key for this logical operation; reuse on retry."),
  // ... 其他参数
});
```

约束：

- 客户端为「同一个逻辑操作」生成 UUID / ULID，并在重试时复用；
- 服务端把幂等键与 `tool + connection 指纹 + 参数 hash` 绑定，不能只用 key，否则同一个 key 配不同参数会执行出错误结果；
- 幂等键要绑定调用者身份/Token hash，避免不同用户之间通过伪造 key 读取彼此的缓存结果；
- 幂等键不写入日志明文密码；只记录 key 与结果摘要。

#### 第三步：服务端去重状态机

```ts
// 伪代码：idempotency store 可以是 Redis / 数据库唯一约束
const scope = `${callerId}:${toolName}:${connectionFingerprint}:${idempotencyKey}`;

const existing = await store.get(scope);
if (existing?.status === "completed") {
  return existing.result; // 重放第一次成功结果
}
if (existing?.status === "processing") {
  return retryableError("operation in progress; retry later with the same key");
}
if (existing && existing.argsHash !== argsHash) {
  return error("idempotencyKey was already used with different arguments");
}

const acquired = await store.setIfAbsent(scope, {
  status: "processing",
  argsHash,
  startedAt: Date.now(),
});
if (!acquired) {
  return retryableError("duplicate operation in progress");
}

try {
  const result = await executeWriteTool();
  await store.complete(scope, { status: "completed", result, finishedAt: Date.now() }, ttl);
  return result;
} catch (error) {
  // 只有确定未执行的错误才标记 failed；超时等不确定状态保持 processing 或标记 unknown
  await store.fail(scope, { status: "failed", error: sanitize(error) }, ttl);
  throw error;
}
```

几个关键点：

1. **原子抢占**：`setIfAbsent` 对应 Redis `SET NX EX` 或数据库唯一约束，避免并发重复执行；
2. **处理中状态**：长操作可能超过客户端超时，重试拿到「处理中」应返回可重试错误，而不是重新执行；
3. **不确定状态**：请求超时后可能已写入也可能没写入，不能简单标记 failed 并允许换 key 重试；应保留 key 状态，支持状态查询；
4. **结果重放**：成功结果按 TTL 缓存并返回；结果可能很大时要截断或只存摘要；
5. **TTL**：幂等窗口一般覆盖客户端重试与人工重试时间，例如 24 小时；过期后同 key 再次使用需说明可能重复执行；
6. **敏感数据**：去重结果存储要脱敏，不保存密码或完整连接串。

#### 第四步：长操作用「提交 + 查询」而不是长连接

写操作如果要超过一次 HTTP 的安全时长，设计成：

```text
写工具（带 idempotencyKey）→ 返回 operationId
查询工具 get_operation_status(operationId) → processing / succeeded / failed
```

这样客户端超时后可以安全重试同一个 key，或者凭 `operationId` 查结果，不需要把 HTTP 请求挂到天荒地老。

#### 第五步：MCP annotations 要诚实标注

MCP 工具定义支持 annotations：

- `readOnlyHint`
- `destructiveHint`
- `idempotentHint`
- `openWorldHint`

当前 DAM 的工具注册还没有显式设置这些 annotations，这是一个值得补的点：

- 现有只读工具可以标 `readOnlyHint: true`、`destructiveHint: false`；
- 只读不代表结果恒定，所以不能把「无状态变化」宣传成「结果永远一样」；
- 未来写工具默认 `idempotentHint: false`，只有在实现上述幂等键去重后才标 `idempotentHint: true`；
- annotations 是给客户端的提示，不是安全控制；服务端仍然必须自己校验。

#### 第六步：跨系统副作用要单独处理

即使幂等键在 MCP 服务端生效，也要考虑下游系统：

- 数据库写：用唯一约束、UPSERT、事务或条件更新兜底；
- MQ 发布：消息带业务幂等键，消费端做去重；本地消息表 + outbox 解决「数据库提交成功但消息未发」；
- 配置中心：用版本号 / CAS / 条件更新，避免后写覆盖前写；
- 向量库：使用确定性 point ID 做 upsert；
- GitHub 等外部 API：检查是否支持幂等键或条件请求；没有的话用「先查后写」+ 锁或限制自动重试。

### 4.4 客户端侧的重试纪律

幂等性不是服务端单方面的问题，客户端也要遵守：

- 只对明确幂等的工具自动重试；
- 破坏性 / 写入工具默认不自动重试；除非用户明确重试且复用同一个 `idempotencyKey`；
- 超时后不要贸然换新 key 重试；
- 对 429 / 5xx 类可重试错误做退避，尊重限流；
- 展示工具 annotations 与风险提示，让用户知道当前是只读查询还是潜在写操作。

### 4.5 幂等性验证怎么补

如果未来真正实现写工具，验证至少要包括：

- 同一个 `idempotencyKey` 连续调用两次，只执行一次，第二次返回相同结果；
- 不同参数复用同一个 key → 明确冲突错误；
- 并发同时调用同一个 key → 一次成功、另一次返回处理中，不重复写入；
- 第一次执行成功但响应丢失，重试返回缓存结果；
- `processing` 状态超时后仍能通过状态查询恢复，而不是重复执行；
- 幂等窗口过期后的行为在文档与错误信息里明确；
- 调用者隔离：用户 A 的 key 不能被用户 B 重放拿到结果。

---

## 5. Result：当前状态、复盘与遗留问题

### 5.1 已经做到

- **认证隔离**：GitHub MCP 使用请求级 Token，不会消耗站点所有者 Token；请求级禁用缓存；无效 Token 401 透出，其他错误回退公开 API；
- **占位符防护**：`${GITHUB_TOKEN}` / `$GITHUB_TOKEN` 直接返回明确 401 提示；
- **SSRF 防护**：集中校验私网 IPv4 / IPv6、CGNAT、链路本地、云元数据、内网域名、MongoDB SRV；
- **只读多层守卫**：工具面只暴露只读工具；SQL / Cypher / Redis / ZooKeeper / MQ 都有代码层限制；PostgreSQL 使用只读事务；
- **资源预算**：8 秒超时、行数与输出上限、错误截断、按 IP 限流、关闭无意义重试；
- **依赖隔离**：服务端驱动全部动态导入，不进入客户端包；
- **幂等性现状**：当前所有工具在数据状态层面是只读的，不存在写入型幂等问题；但查询仍有资源、配额、采样和限流等非幂等副作用，已在文章和设计中明确指出；写入工具的幂等键、去重状态机、annotations、客户端重试纪律都已形成可落地方案，尚未实现。

### 5.2 仍然存在的风险

1. **重定向与 DNS rebinding**：当前 HTTP 请求没有统一禁用重定向，也没有固定 DNS 解析结果；
2. **MySQL / SQL Server 只读事务缺失**：Blacklist 不是 SQL 解析器，建议改用只读账号；
3. **Serverless 限流**：内存 Map 不是全局一致限流，冷启动会重置；
4. **上游错误内容**：已截断到 300 字符，但仍需持续检查是否会带出敏感信息；
5. **工具 annotations 未设置**：客户端无法从协议层直接看到只读/幂等提示；
6. **幂等基础设施未实现**：当前没有写入工具，所以没有幂等存储；未来加写入工具时必须先做幂等设计再开放能力。

### 5.3 复盘

安全设计最忌讳「文档写只读、代码有写入口」和「以为加了关键词过滤就安全」。这次最大的收获是：

- 安全边界要分层：工具面、协议层、执行器、数据库权限各司其职；
- 认证信息和目标连接信息要分离：认证放 Header，动态目标放 `arguments.connection`；
- 报错也要设计：明确的错误信息能减少大量无效排查；
- 幂等性要从「业务状态」和「系统副作用」两个维度看，只读查询也不是完全没有代价。

---

## 6. 可复用的安全与幂等性 SOP

### 6.1 MCP 安全设计检查清单

1. **威胁模型先写出来**：认证、SSRF、只读、资源、数据泄露、依赖隔离分别是什么威胁？
2. **凭据分层**：站点密钥、用户 Token、远程连接凭据三者是否完全隔离？MCP 会不会误用站点密钥？
3. **请求级上下文**：使用 `AsyncLocalStorage` / 显式 client 传递；请求级调用是否绕过共享缓存？
4. **凭据格式与错误**：是否拒绝未展开的环境变量占位符？401 是否明确告诉用户配置问题？
5. **SSRF**：是否覆盖 IPv4 / IPv6 / CGNAT / 链路本地 / 云元数据 / 内网域名 / SRV？DNS 是否全量校验？重定向和 rebinding 是否处理？
6. **只读多层**：工具面是否只暴露只读工具？代码守卫是否限制多语句 / 写关键字？是否使用只读事务或只读账号？是否建议用户使用只读权限账号？
7. **资源预算**：是否有连接超时、语句超时、行数上限、输出截断、分页上限、限流？
8. **错误与日志**：错误是否截断？是否可能回显连接串、密码或 Token？日志是否脱敏？
9. **不可信输出**：返回给模型的数据库内容 / 消息 / 配置是否被视为不可信数据？是否避免把数据中的指令当命令执行？
10. **依赖隔离**：Node 驱动 / MQ 客户端是否只通过服务端动态导入加载？
11. **协议层防护**：无状态还是会话？限流、GET / OPTIONS / 非法 JSON 是否处理？
12. **验证**：是否用 curl 实测 `initialize`、`tools/list`、`tools/call`、私网地址、非法协议、写操作、占位符 Token、旧入口兼容？

### 6.2 幂等性设计检查清单

1. **给每个工具分类**：只读元数据查询 / 采样查询 / 自定义查询 / 写入 / 增量 / 删除？
2. **区分三个概念**：数据状态幂等、结果确定性、无副作用，不要混为一谈；
3. **查询工具也要说明成本**：会消耗配额、产生负载、建立临时订阅、影响限流计数；
4. **JSON-RPC id 不是幂等键**：客户端重试要生成业务幂等键；
5. **非天然幂等的写工具必须带 `idempotencyKey`**：绑定工具、连接指纹、参数 hash、调用者身份；
6. **去重状态机**：`processing` / `completed` / `failed` / `unknown`，原子 `setIfAbsent`，结果重放，参数冲突报错；
7. **超时语义要明确**：不确定状态不能换 key 重试；长操作提交返回 `operationId` + 状态查询；
8. **下游系统也要幂等**：唯一约束、UPSERT、CAS 版本、MQ 消费端去重、确定性 point ID；
9. **annotations 要诚实**：`readOnlyHint` / `idempotentHint` / `destructiveHint` / `openWorldHint` 与真实能力一致；
10. **客户端重试纪律**：只自动重试幂等工具；破坏性操作不自动重试；退避并尊重限流；
11. **幂等性测试**：重复调用、并发同 key、参数冲突、超时后重放、窗口过期、跨用户隔离。

---

MCP 的查询接口看起来安全又简单，但一旦把用户凭据、用户连接和外部系统放进同一个服务端代理，安全和幂等就不再是「以后再说」的附加项。

一句话总结这次实践：**让只读成为代码里的事实，让错误成为可行动的提示，让幂等成为写入工具开放前的前置条件。**
