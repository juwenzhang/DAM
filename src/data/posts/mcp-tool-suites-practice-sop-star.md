---
slug: mcp-tool-suites-practice-sop-star
title: 在个人站里写 MCP：从 GitHub 到 5 套工具套件的真实实践、深度思考与 SOP
description: 以 DAM 项目为样本，按 STAR 法则复盘 MCP 工具套件的设计、安全边界、协议取舍、目录拆分、远程只读引擎扩展与验证流程，并沉淀一套可复用的 MCP 开发 SOP。
date: 2026-12-20
tags: [mcp, tanstack-start, typescript, security, ssrf, architecture]
coverImage: /blog-covers/mcp-tool-suites-practice-sop-star.webp
---

# 在个人站里写 MCP：从 GitHub 到 5 套工具套件的真实实践、深度思考与 SOP

这不是一篇「三行代码跑通 MCP Hello World」的教程。

它记录的是我在 DAM 项目里，把一个个人博客 / 作品集站点逐步改造成 **5 套 MCP 工具套件、21 个数据库与中间件引擎、上百个只读工具** 的过程：哪里踩了坑，为什么这样设计，哪些地方是权衡而不是标准答案，以及如果再来一次，我会按什么 SOP 推进。

文章按 STAR 法则组织：

- **Situation**：项目背景与约束；
- **Task**：目标、非目标与验收标准；
- **Action**：架构决策、实现过程、安全模型与踩坑；
- **Result**：验证结果、复盘与遗留问题。

中间会穿插可复用的检查清单与模板，希望能让你在写自己的 MCP 时少走一些弯路。

---

## 0. 先说结论：MCP 不是「把接口包一层」

写完五套套件之后，我最大的感受是：

> MCP 的难点不在协议本身，而在**能力边界、安全模型、输出预算与客户端体验**。

协议只是壳。真正决定一个 MCP 好不好用的，是下面这些问题：

1. **模型该看到什么？** 工具描述、参数说明、返回结构是否足够清晰？
2. **模型不该做什么？** 是否只读？是否能防止删除、写入、发送消息？
3. **服务端能接触什么？** 用户自带凭据还是站点密钥？是否可能被诱导连接内网？
4. **一次调用会返回多少东西？** 会不会把整张表、整个 topic、几千行日志一次性塞给模型？
5. **失败时怎么表达？** 是模糊的 500，还是能指导下一步的明确错误？
6. **客户端怎么接入？** `.mcp.json`、CLI 命令、Header 认证、Playground 是否一致？
7. **如何验证？** 不是「页面能打开」，而是错误路径、私有地址、协议不匹配、只读限制都测过。

这些问题的答案，比「用了哪个 SDK」重要得多。

---

## 1. STAR 总览

| 阶段 | 内容 |
| --- | --- |
| **Situation** | DAM 是 TanStack Start + Vercel 的个人数字枢纽，已有 GitHub 作品集数据、服务端 Server Functions 与统一 SEO / i18n 体系；希望把站点的查询能力 MCP 化，并支持远程数据库 / 消息队列 / 向量图谱 / 注册配置中心的只读探索 |
| **Task** | 在服务端安全暴露 MCP 能力：GitHub 使用客户端自带 Token；远程引擎由请求传入连接信息、只读、拒绝内网；统一 UI、Playground、i18n、文档与验证；目录按套件可维护 |
| **Action** | 定义共享远程协议与 SSRF / 网络工具；封装统一路由工厂；GitHub 接入官方 SDK + 请求级认证；实现 Database / MQ / Vector / Register & Config 执行器；重构目录为 `components/` + 5 个 `*-mcp/` + `shared/`；补齐 Market / 套件页 / 路由 / sitemap / 文档；构建后逐项验证 |
| **Result** | 5 套件、21 个引擎、上百个只读工具；中英文 SSR 正常；私有地址 / 错误协议 / 写操作被拒绝；驱动动态加载验证通过；`tsc` / Biome / `build` 全部通过 |

下面展开细节。

---

## 2. Situation：为什么在个人站点里做 MCP

### 2.1 站点本身已经是一个「开发数据聚合器」

DAM 的定位不只是博客，而是个人开发枢纽：

- 博客与文章；
- GitHub 作品集、提交记录、README、代码浏览；
- 工作 / 实习经历；
- 统计数据；
- 以及后来加入的 MCP Market。

站点原本通过 TanStack Start 的 Server Functions 聚合 GitHub 数据，服务端持有 `GITHUB_TOKEN`，浏览器只调用自己的 `_serverFn`，不接触任何密钥。这符合项目一直以来的原则：

- 第三方 API 必须经过服务端代理；
- 密钥只放服务端环境变量；
- 外部接口失败要降级，而不是整页崩溃；
- 前端只调用自己的接口。

当 AI 客户端（Claude Code、Cursor 等）成为新的「使用者」时，问题自然出现：

> 既然这些查询能力都在服务端，能不能让 AI 客户端也通过一个标准协议调用？

答案就是 MCP（Model Context Protocol）。

### 2.2 真实存在的约束

这个项目不是独立的后端服务，而是嵌在 TanStack Start + Vite + Nitro + Vercel 里的全栈应用。约束非常多：

1. **框架约束**：TanStack Start file-router；API 路由和服务端路由都放在 `src/routes/api/...`。
2. **部署约束**：Serverless / 边缘环境，不适合维护长连接和有状态会话。
3. **包管理约束**：强制 pnpm；不能引入 package-lock / yarn.lock。
4. **类型与质量约束**：TypeScript 严格检查、Biome、React Compiler。
5. **安全约束**：密钥不能进客户端包；不能读取用户提供的任意内网地址；MCP 不能消耗站点所有者 Token。
6. **内容约束**：所有公开页面要有 SEO head、404、JSON-LD、sitemap；文案统一走 Paraglide，中英文都要有。
7. **维护约束**：早期 `src/features/projects/` 下文件平铺，`server.ts`、各种面板、图表、工具定义混在一起，加第二第三个套件时已经明显混乱。

这些约束直接影响了后面的架构选择。

### 2.3 最初的形态：只有一个 GitHub MCP

一开始的 MCP 只有 GitHub 一个套件：

- `/api/github` 使用 `@modelcontextprotocol/sdk` 的 `McpServer` 和 `WebStandardStreamableHTTPServerTransport`；
- 工具包括仓库、提交、diff、活动、README、代码、语言统计等；
- 最初站点页面和 MCP 共用服务端 `GITHUB_TOKEN`。

后来发现一个根本性的问题：**MCP 不应该消耗站点所有者 Token**。

于是做了第一次重要改造：

- 站点页面继续使用服务端环境变量里的 Token；
- MCP 请求改为从请求头解析用户自己的 Token：
  - `Authorization: Bearer ...`
  - 兼容 `X-GitHub-Token`
- 未携带 Token 时，回退到 GitHub 免认证公开接口；
- 请求级 Token 通过 `AsyncLocalStorage` 建立上下文，不走全局缓存。

这一步是整个项目里「安全边界」意识真正建立起来的地方。

---

## 3. Task：目标、非目标与验收标准

### 3.1 目标

1. **统一入口体验**：在 `/projects/mcp` 提供 MCP Market，列出所有套件；每个套件有自己的页面、工具清单、连接配置与 Playground。
2. **多类引擎支持**：
   - Database：PostgreSQL、MySQL、MariaDB、SQL Server、MongoDB、Redis、Elasticsearch、ClickHouse；
   - MQ：Apache Kafka、RabbitMQ、Apache Pulsar、MQTT；
   - Vector & Graph：Qdrant、Milvus、Weaviate、ChromaDB、Neo4j；
   - Register & Config：etcd、ZooKeeper、Nacos、Consul。
3. **只读优先**：所有远程连接类工具不提供写入、删除、发送、修改能力。
4. **安全**：
   - 连接信息由请求传入，不落库；
   - 每次调用独立连接，8 秒超时；
   - 拒绝本地 / 内网 IP、内网域名、云元数据地址；
   - 不把用户凭据写入日志或错误信息。
5. **可维护**：目录按 MCP 套件拆分，公共能力沉到 `shared/` 和 `components/`。
6. **可验证**：类型检查、Biome、生产构建、preview 下的页面与 API 实测。

### 3.2 非目标

明确不做，反而能避免过度设计：

- **不做写操作**：不提供发消息、写数据库、修改配置、创建 topic 等工具；
- **不保存用户连接信息**：没有「连接管理」数据库；每次请求自带；
- **不做长连接会话**：不维护 Kafka consumer、MQTT 长期订阅、Redis 连接池；
- **不做通用 SQL / Redis 执行器**：只提供白名单式只读工具，避免「一个万能工具包打天下」；
- **不引入 tRPC / oRPC**：项目约束优先 Server Functions / 服务端路由；
- **不追求覆盖所有数据库**：覆盖常见类别与主流引擎，保持边界清晰。

### 3.3 验收标准

- 5 套套件页面均可访问，中英文 SSR 正常；
- `/api/github` 支持用户自带 Token，无效 Token 返回明确 401，未带 Token 回退公开接口；
- 远程套件拒绝私有地址、协议不匹配、未知类型；
- 远程套件驱动可正常动态加载，不出现「模块缺失」类错误；
- 写操作被拒绝：SQL 非只读、Cypher 写语句、Kafka/MQTT 发送类工具；
- Playground 可直接调用并展示结果；
- `sitemap.xml` 包含 MCP Market 与 5 个套件页；
- `pnpm exec tsc --noEmit`、`pnpm exec biome check`、`pnpm build` 通过；
- 文档同步更新到 `docs/`。

---

## 4. 深度思考：写 MCP 之前必须先想清楚的 8 件事

### 4.1 协议选择：官方 MCP SDK 还是统一 JSON 信封？

这是项目里最值得讨论的取舍。

#### GitHub MCP：完整接入官方 SDK

GitHub 套件使用的是官方 `@modelcontextprotocol/sdk`：

- `McpServer` 注册工具；
- `WebStandardStreamableHTTPServerTransport` 处理 Streamable HTTP；
- 返回标准 MCP JSON-RPC 响应；
- 客户端可以直接通过 `.mcp.json` 或 `claude mcp add --transport http ...` 接入。

原因是 GitHub 套件是「站点自己的一组固定查询能力」，无用户连接信息，适合标准 MCP 协议。

#### 远程连接套件：统一 JSON 信封作为传输层

Database / MQ / Vector / Register & Config 套件当前采用统一请求格式：

```json
{
  "connection": {
    "type": "postgres",
    "url": "postgres://user:pass@host:5432/db"
  },
  "tool": "db_info",
  "arguments": {}
}
```

响应统一为：

```json
{
  "content": [{ "type": "text", "text": "..." }],
  "isError": false
}
```

为什么不在第一版就全部套一层 MCP SDK？

- **连接信息是 per-request 的**：每个用户、每次调用都有自己的 connection；如果走完整 MCP 协议，需要在工具 arguments 里再嵌套 connection 对象；
- **Playground 与客户端共用同一个执行入口**：UI 的「执行远程工具」按钮直接 POST 这个端点；
- **先验证能力与安全边界**：SSRF、只读、超时、限流这些逻辑与协议无关，先把执行器做稳；
- **减少一次性复杂度**：动态 import 服务端驱动、统一错误结构、限流都可以在薄传输层里先稳定。

**代价也很明确**：第一版的远程套件不能直接被标准 MCP 客户端当成 `mcpServers` 使用。后续的标准化路径不是重写执行器，而是**薄封装**（已落地）：

- 保留 `runDatabaseTool` / `runMqTool` / `runVectorTool` / `runRegisterConfigTool`；
- 同一个 `/api/database`、`/api/mq`、`/api/vector`、`/api/register-config` 端点按请求体自动分流：页面 Playground 继续走 JSON 信封，标准 MCP 客户端走 Streamable HTTP（无状态 JSON 模式）；
- 用 `McpServer` 注册各引擎工具，工具名带引擎前缀（如 `postgres_list_tables`、`kafka_list_topics`），连接信息在每次工具调用的 `arguments.connection` 中动态传入（对象或 URL 字符串），客户端配置只保留端点 URL，不写死地址和密码；
- 页面套件页同步生成 `claude mcp add`、`.mcp.json` 与 `tools/call` 参数示例，和 GitHub MCP 一样可以直接复制接入。

这个决策写下来，比假装「已经支持所有 MCP 客户端」更诚实，也避免未来重复实现；标准化也不影响原有 Playground。

### 4.2 工具设计：工具是给模型用的 UX

工具名、参数名、描述和返回结构，都是模型理解能力的一部分。

我给自己定的规则：

1. **工具名用 snake_case，动词开头**：`list_tables`、`describe_table`、`list_topics`、`scroll_points`、`read_cypher`。
2. **一个工具只做一件事**：不要设计 `database_query_everything` 这种大而全工具。
3. **描述必须写清楚「能做什么 + 边界」**：
   - 例如：「采样读取表前 N 行（默认 5 行）」；
   - 例如：「仅支持只读 Cypher 查询」。
4. **参数尽量少而明确**：`collection`、`limit`、`filter`、`vector`，避免隐式语义。
5. **输出要有预算**：列表最多 200 条、`LIMIT` 上限、文本截断、采样行数限制。
6. **默认返回摘要而不是全量**：例如 Neo4j 的 `sample_nodes` 默认 25 个，最多 100 个；Pulsar `topic_stats` 只返回速率、存储、backlog、订阅名，而不是整个 stats 原始 JSON。
7. **中英文描述成对维护**：UI 根据 locale 选择；文档和客户端也能读到。

一个反例：

> 把 `SELECT *` 的结果原样返回，既不限制行数，也不裁剪列。

这在 demo 里很爽，在真实环境里很快会把模型上下文打爆，还可能泄露大量敏感数据。

### 4.3 安全模型：SSRF 是远程 MCP 的第一道生死线

远程连接类 MCP 本质上允许用户让服务器去连接某个地址。如果不做限制，它立刻变成一个 **SSRF 代理**：

- 扫描内网服务；
- 读取云元数据 `169.254.169.254`；
- 访问 `localhost` 上的管理接口；
- 通过内网 DNS 访问内部数据库；
- 利用重定向绕过初始校验；
- 通过 IPv6、mapped IPv4、CGNAT 地址绕过黑名单。

#### 我们做了什么

`shared/remote-network.ts` 里集中实现了：

- `isPrivateIp`：拒绝 IPv4 私有段、环回、链路本地、CGNAT 100.64/10、组播、保留段，以及 IPv6 环回、链路本地、ULA、IPv4-mapped IPv6；
- `assertHostAllowed`：
  - 拒绝 `localhost`、`metadata.google.internal`；
  - 拒绝 `.local`、`.internal`、`.localhost`、`.localdomain`、`.home.arpa`；
  - 对域名执行 DNS 解析（`lookup(..., { all: true })`），**任何一个解析结果落在内网都拒绝**；
- `assertMongoSrvAllowed`：对 `mongodb+srv` 解析 SRV 记录并逐个校验；
- `resolveHttpEndpoint`：统一处理 URL 中的用户名密码、scheme alias、默认端口、尾部斜杠；
- `normalizeConnectionUrl`：去除复制粘贴产生的引号、`KEY=` 前缀、换行与空白。

一个简化后的核心片段：

```ts
export async function assertHostAllowed(rawHost: string): Promise<void> {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) throw new Error("连接地址缺少 host");
  if (
    host === "localhost" ||
    host === "metadata.google.internal" ||
    /\.(local|internal|localhost|localdomain|home\.arpa)$/.test(host)
  ) {
    throw new Error("不允许连接本地/内网主机");
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("不允许连接本地/内网 IP 地址");
    return;
  }
  const addresses = await lookup(host, { all: true, verbatim: true });
  if (addresses.length === 0) throw new Error(`无法解析主机: ${host}`);
  for (const { address } of addresses) {
    if (isPrivateIp(address)) {
      throw new Error(`主机 ${host} 解析到内网地址，已拒绝`);
    }
  }
}
```

#### 还没完全解决、但必须写进文档的残余风险

安全设计不能自欺欺人。当前实现仍有几项值得继续加固的点：

1. **HTTP 重定向**：Node `fetch` 默认跟随重定向，理论上公网主机可以 302 到内网地址。生产级实现应设置 `redirect: "manual"` 或校验每一跳。
2. **DNS rebinding**：校验时解析到公网、实际连接时解析到内网的时间差问题；可考虑固定解析结果或连接后校验对端地址。
3. **Serverless 限流**：当前是进程内内存 Map，按 IP 每分钟 20 次；在多实例 / 冷启动场景下不是全局一致限流。真要防刷需要 Redis / KV / 网关限流。
4. **上游错误内容**：当前截断上游错误文本到 300 字符；仍应避免把完整连接串或凭据带进错误。
5. **输出内容信任边界**：数据库内容、MQ 消息、配置内容都是**不可信数据**。即使只是返回给模型，也应在工具描述里提醒模型不要把数据中的指令当命令执行。

把这些写出来，比在文章里宣称「完全安全」更有价值。

### 4.4 密钥模型：站点密钥、用户令牌与请求级上下文

项目里有三类凭据，必须严格分开：

| 凭据 | 用途 | 存放位置 | MCP 是否可用 |
| --- | --- | --- | --- |
| `GITHUB_TOKEN` / `GITHUB_ORG_TOKEN` | 站点 Server Functions 查询作品集 | 服务端环境变量 | 不使用 |
| 用户 GitHub Token | MCP 请求的 GitHub 查询 | 每次请求 Header | 使用 |
| 远程引擎连接信息 / API Key | Database / MQ / Vector / Register 套件 | 请求 body 的 `connection` | 每次请求独立使用 |

GitHub MCP 的实现方式是请求级上下文：

```ts
export function runWithGithubRequestAuth<T>(
  token: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return requestAuthStorage.run(
    token ? { client: new Octokit({ auth: token }), token } : undefined,
    fn,
  );
}
```

配套策略：

- 有请求级 Token 时，`safeCall` 优先使用请求级 Octokit；
- 无效 Token 的 401 会明确透出（让用户知道 Token 有问题）；
- 其他错误（例如组织仓库 403）回退到公开客户端，避免整个查询失败；
- MCP 请求上下文禁用全局缓存，避免把用户 A 的查询结果缓存给用户 B；
- 站点页面不使用请求级上下文，继续走服务端 Token 与缓存。

这里有一个真实踩坑：最初把用户 Token 的 403 也直接抛出，结果某些组织仓库权限不足导致整个 `list_projects` 失败。后来改为「401 透出，其余回退公开客户端」，体验才正常。

### 4.5 只读的工程实现：不是「文档写只读」就行

「只读」必须落实到代码层，而不是 UI 文案。

#### SQL 类

- 只提供只读工具（`db_info`、`list_tables`、`describe_table`、`sample_rows` 等）；
- 如果提供 `query` 工具，只允许 `SELECT` / `WITH` / `SHOW` / `EXPLAIN` 等只读语句；
- 拒绝多语句、写入关键字、`INTO`、`COPY`、`CALL` 等危险模式；
- MySQL / MariaDB / PostgreSQL / SQL Server 各自只读守卫分别处理。

#### Neo4j

- 只允许单条语句；
- 拒绝 `CREATE`、`MERGE`、`DELETE`、`DETACH`、`SET`、`REMOVE`、`DROP`、`ALTER`、`GRANT`、`REVOKE`、`FOREACH`、`LOAD CSV` 等；
- 拒绝部分 `CALL apoc.*` / `CALL dbms.*` 变更过程；
- 建议查询自带 `LIMIT`，结果最多截断 500 行。

这里要承认：关键字过滤不是完整的 Cypher 解析器。真正的强隔离应该在数据库侧使用只读账号 / 只读事务。我们在文档和工具描述里都建议用户使用**只读权限的账户**，代码过滤是第二道保险。

#### MQ / Vector / Register

- 不提供发送消息、创建 topic、写入向量、修改配置的工具；
- MQTT 只做订阅采样，并在结束或达到上限时断开；
- Kafka 只使用 admin 客户端做描述查询；
- ZooKeeper 只允许 4lw 中的只读命令：`ruok`、`srvr`、`mntr`、`conf`；
- Consul / etcd / Nacos 只使用 GET / range / 查询类接口。

### 4.6 动态导入：别把服务端驱动打进客户端包

这是一个很容易忽略但很关键的点。

数据库驱动（`pg`、`mysql2`、`ioredis`、`mongodb`、`mssql`）、MQ 客户端（`kafkajs`、`mqtt`）都是 Node 端依赖。如果把 `remote.ts` 静态导入到路由文件或被客户端组件引用，构建体积会膨胀，甚至出现 Node API 在浏览器报错。

项目里的做法：

```ts
// src/routes/api/(mcp)/mq.ts
const handlers = createRemoteMcpHandlers<RemoteMcpConnection>({
  rateMax: 20,
  run: async (connection, tool, args) => {
    const { runMqTool } = await import("#/features/projects/mq-mcp/remote");
    return runMqTool(connection, tool, args);
  },
});
```

同时：

- UI 的 `tools.ts` 只放纯元数据（引擎列表、工具描述），不引入任何 Node 依赖；
- `remote.ts` 内部再按需 `await import("kafkajs")` / `await import("mqtt")`；
- 静态导入只保留在服务端路由的动态 import 路径里。

这样客户端只拿到工具清单与连接表单，真正执行时才加载驱动。

### 4.7 统一响应与错误分类

统一响应格式让 UI 只需要一套渲染逻辑：

```ts
export interface RemoteToolResponse {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}
```

错误分三层：

1. **HTTP 层错误**：路由解析失败、限流，返回 400 / 429，body 仍是 `isError: true` 的 JSON；
2. **连接校验错误**：未知类型、协议不匹配、私有地址，直接返回可读错误；
3. **执行错误**：驱动连接失败、权限不足、查询失败，返回 `operationErrorResult(error)`，截断信息并保留上下文。

关键点：

- 错误信息要能指导下一步：`不允许连接本地/内网 IP 地址` 比 `Internal Server Error` 有用；
- 不要把所有错误都变成 500；Playground 才能把 `content[0].text` 显示出来；
- 上游错误要截断，避免整页 HTML 或超长堆栈。

### 4.8 输出预算与性能：Serverless 没有「慢慢等」

- 每个远程调用统一 8 秒超时（`AbortSignal.timeout(8000)`）；
- Kafka 客户端设置 `connectionTimeout: 8000`、`requestTimeout: 8000`、`retry: { retries: 0 }`：
  - 真实踩坑：默认重试会在不可达 broker 上卡很久，preview 测试时 curl 16 秒都拿不到响应；
  - 关掉重试后 8 秒左右稳定返回「Connection timeout」；
- MQTT 设置 `connectTimeout: 8000`、`reconnectPeriod: 0`，避免后台无限重连；
- ZooKeeper socket 8 秒超时；
- 列表与采样都有上限，避免大响应。

---

## 5. Action：从平铺目录到 5 套件，具体做了什么

### 5.1 第一阶段：目录重构，先把边界划清楚

最初的 `src/features/projects/` 是平铺的：

```text
projects/
  server.ts
  github-mcp-panel.tsx
  database-mcp-panel.tsx
  mcp-market-page.tsx
  ...
```

随着套件增加，问题很明显：

- 不知道某个文件属于 GitHub 还是 Database；
- import 路径越来越长、容易写错；
- 公共 UI 与业务逻辑混在一起；
- 加新套件需要改很多无关文件。

重构后的结构：

```text
src/features/projects/
├─ components/
│  ├─ ProjectsTabs.tsx
│  ├─ project-components.tsx
│  ├─ activity-chart.tsx
│  ├─ language-chart.tsx
│  ├─ material-icons-page.tsx
│  └─ mcp/
│     ├─ market-page.tsx
│     ├─ suite-page.tsx
│     ├─ remote-mcp-panel.tsx
│     └─ shared.tsx
├─ github-mcp/
│  ├─ server.ts
│  ├─ request-auth.ts
│  ├─ tools.ts
│  └─ panel.tsx
├─ database-mcp/
│  ├─ remote.ts
│  ├─ tools.ts
│  └─ panel.tsx
├─ mq-mcp/
│  ├─ remote.ts
│  ├─ tools.ts
│  └─ panel.tsx
├─ vector-mcp/
│  ├─ remote.ts
│  ├─ tools.ts
│  └─ panel.tsx
├─ register-config-mcp/
│  ├─ remote.ts
│  ├─ tools.ts
│  └─ panel.tsx
└─ shared/
   ├─ remote-types.ts
   ├─ remote-network.ts
   ├─ remote-result.ts
   └─ remote-mcp-route.ts
```

命名上有一个细节：用户最初写的是 `registerConfig-mcp`，我最终采用 kebab-case 的 `register-config-mcp`，与 `database-mcp`、`github-mcp` 保持一致。目录名最好让所有套件遵循同一种风格，否则长期维护会很别扭。

每个远程套件基本固定为四个文件：

- `tools.ts`：引擎元数据 + 工具清单 + 中英文描述（纯前端可引用）；
- `remote.ts`：连接校验 + 只读执行器（仅服务端动态导入）；
- `panel.tsx`：套件面板（基于通用 `RemoteMcpPanel`）；
- `routes/api/(mcp)/xxx.ts`：服务端路由入口。

公共层：

- `shared/remote-types.ts`：`RemoteMcpConnection`、`RemoteToolResponse`、`RemoteToolInfo`、`RemoteEngineMeta`；
- `shared/remote-network.ts`：SSRF 校验、URL 解析、默认端口、鉴权头、参数清洗工具；
- `shared/remote-result.ts`：安全 JSON 序列化（处理 BigInt / BSON 等）、`textResult`、`operationErrorResult`；
- `shared/remote-mcp-route.ts`：统一限流、body 解析、错误响应与 GET / OPTIONS 处理。

这套结构的最大好处是：**新增一套远程套件时，只需要关心「引擎差异」**，不用再复制限流、SSRF、响应格式与面板布局。

### 5.2 第二阶段：把安全与连接逻辑抽成共享层

以 `shared/remote-network.ts` 为例，它不仅是工具函数集合，更是整个远程套件的「边界层」：

- 所有 host 校验走 `assertHostAllowed`；
- 所有 HTTP 型连接走 `resolveHttpEndpoint`，统一处理 URL 中的凭据、scheme alias、默认端口与路径前缀；
- 所有用户粘贴的 URL 先经过 `normalizeConnectionUrl`：
  - 去掉 `DATABASE_URL=`、`MQTT_URL=` 之类的前缀；
  - 去掉外层引号、尖括号；
  - 去掉空白与换行。
- 参数解析统一使用 `requireTrimmedString`、`optionalTrimmedString`、`parseOptionalObject`、`clampInt`，避免每个引擎各写一套校验。

统一路由工厂 `createRemoteMcpHandlers` 负责：

- 每 IP 每分钟 20 次的内存限流；
- 解析 `{ connection, tool, arguments }`；
- 统一返回 JSON；
- GET 返回 405，OPTIONS 返回 204；
- 捕获路由级异常返回 400 + `isError: true`。

Database 路由后来也改为复用这个工厂，删掉手写限流代码，减少重复。

### 5.3 第三阶段：GitHub MCP 的请求级认证

GitHub MCP 是唯一完整接入官方 SDK 的套件，核心链路：

```text
客户端（Authorization: Bearer <用户 token>）
  → /api/github
  → parseGithubRequestToken(request)
  → runWithGithubRequestAuth(token, () => McpServer handle)
  → 工具 handler 内部调用 server.ts 的查询函数
  → safeCall 读取 getGithubRequestAuth()
  → 请求级 Octokit 或公开 Octokit
```

几个关键设计：

1. **Token 解析兼容两种 Header**：`Authorization: Bearer ...` 与 `X-GitHub-Token`；格式非法时返回 401 JSON-RPC 错误。
2. **请求级上下文用 `AsyncLocalStorage`**：不需要把 Octokit 实例层层传参，现有 `server.ts` 函数签名保持稳定。
3. **缓存隔离**：`isRequestScopedGithubCall()` 为 true 时禁用仓库、活动、语言、README、代码等全局缓存，避免用户数据串缓存。
4. **错误策略**：
   - 使用用户 Token 且返回 401（Bad credentials）→ 抛出，让客户端知道 Token 无效；
   - 403 / 其他错误 → 回退公开客户端，尽量返回公开数据；
   - 无用户 Token → 直接使用公开客户端。
5. **组织仓库特殊处理**：`listAllRepos` 对组织仓库使用 `[请求级 client, publicOctokit]` 或 `[publicOctokit]`，避免单个组织权限不足拖垮整个列表。

同时 UI 里补充了 GitHub Token 申请指南：Fine-grained token 五步流程、Classic token 备选、直链按钮与「不要把 Token 提交到仓库」提示。这一步看似是文案工作，实际上直接降低了接入门槛。

### 5.4 第四阶段：Database MCP 扩展到 8 个引擎

Database MCP 是最早的远程套件，也是后面所有远程套件的模板。

支持类型：

- PostgreSQL（`pg`）
- MySQL / MariaDB（`mysql2`）
- SQL Server（`mssql`）
- MongoDB（`mongodb`）
- Redis（`ioredis`）
- Elasticsearch（HTTP REST）
- ClickHouse（HTTP 接口）

实现要点：

1. **连接方案校验**：`postgres:` / `mysql:` / `mariadb:` / `sqlserver:` / `mongodb:` / `mongodb+srv:` / `redis:` / `http(s):` 各自匹配；`mongodb+srv` 额外解析 SRV 并校验节点。
2. **MariaDB 别名**：`mariadb:` URL 在传给 `mysql2` 前替换为 `mysql:`；工具定义复用 MySQL，但 `DB_TYPES` 单独展示。
3. **Redis 细节**：支持 `username`、`password`、`tls`、`database`；只读工具包括 info / status / key 查询 / scan / type / ttl 等。
4. **SQL Server 动态导入**：`mssql` 与 `@types/mssql` 单独引入；连接 8 秒超时；查询结果映射为统一结构。
5. **MongoDB 动态导入**：`db_info` / `db_status` 在受限命令不可用时降级；`list_databases`、`list_collections`、`describe_collection`、`list_indexes`、`sample_docs`、`count_docs`、`find_docs` 等只读操作；`collection_stats` 使用 `$collStats`。
6. **Elasticsearch**：REST 接口，支持 API Key（`Authorization: ApiKey` 或项目约定的 Header 方案）优先于 Basic；只读接口：cluster 状态、索引列表、mapping、search、count、get document、aliases、nodes。
7. **ClickHouse**：HTTP 接口加只读参数：
   - `default_format=JSON`
   - `readonly=1`
   - `max_execution_time=5`
   - `max_result_rows=...`
   - `result_overflow_mode=break`
8. **统一结果**：错误统一走 `operationErrorResult`，返回可读文本；不把密码拼进错误。

在验证时，我发现一个细节：驱动模块缺失和连接失败在错误文本上很容易混淆。因此验证「驱动是否正常加载」不能只看错误是否出现，还要看错误类型：

- 私有地址 → 「不允许连接本地/内网 IP 地址」；
- 公开不可达地址 / 超时 → 「Connection timeout」「fetch failed」「Server selection timed out」等；
- 如果出现 `Cannot find module`，才是依赖或动态 import 问题。

这个区分后来成为所有远程套件验证的固定检查项。

### 5.5 第五阶段：扩展 MQ / Vector / Register & Config

有了共享层之后，新增套件的流程就非常清晰：

#### MQ MCP（`/api/mq`）

- **Kafka（`kafkajs`）**：
  - 支持多 broker：`kafka://broker1:9092,broker2:9092` 或 host 字段逗号分隔；
  - 每个 broker 都经过 `assertHostAllowed`；
  - 工具：`cluster_info`、`list_topics`、`describe_topic`、`list_consumer_groups`、`describe_group`、`list_offsets`；
  - KafkaJS 配置：`connectionTimeout: 8000`、`requestTimeout: 8000`、`retry: { retries: 0 }`；
  - SASL PLAIN 可选，SSL 可选；
  - `admin.connect()` 失败时确保 `disconnect()`，避免残留连接。
- **RabbitMQ Management API**：
  - 默认端口 15672；
  - Basic Auth（支持 URL 中的 user:pass 或 apiKey 兜底）；
  - 工具：`broker_info`、`list_vhosts`、`list_queues`、`describe_queue`、`list_exchanges`、`list_bindings`、`list_consumers`、`list_nodes`；
  - vhost 优先取 arguments，其次 connection.database，默认 `/`。
- **Apache Pulsar Admin API**：
  - 默认端口 8080；
  - 支持 Bearer token（`apiKey`）或 Basic；
  - 工具：`cluster_info`、`list_tenants`、`list_namespaces`、`list_topics`、`topic_stats`、`list_subscriptions`、`lookup_topic`；
  - topic 支持 `persistent://tenant/namespace/topic` 完整格式，也支持 `tenant` + `namespace` 参数。
- **MQTT（`mqtt`）**：
  - 默认端口 1883，支持 `mqtt://` / `mqtts://`；
  - `connectTimeout: 8000`、`reconnectPeriod: 0`；
  - 工具：`broker_status`、`sample_messages`（订阅一段时间收集消息）、`sys_stats`（订阅 `$SYS/#`）；
  - 输出 payload 截断到 5000 字符，采样时长与条数均有限制。

#### Vector MCP（`/api/vector`）

- **Qdrant**（默认 6333）：`api-key` Header；`list_collections`、`collection_info`、`scroll_points`、`count_points`、`search_points`。
- **Milvus**（默认 19530）：RESTful v2 API；统一检查响应 `code !== 0` 并抛出 `message`；支持 `dbName`；`list_databases`、`list_collections`、`describe_collection`、`query`、`search`。
- **Weaviate**（默认 8080）：`/v1/meta`、`/v1/schema`、`/v1/objects`、`/v1/objects/{class}/{id}`；Bearer token 或 Basic。
- **ChromaDB**（默认 8000）：优先 v2 API（`/api/v2/tenants/default_tenant/databases/{db}/collections`），404 回退 v1；`list_collections`、`collection_info`、`count_collection`、`get_documents`、`query_collection`。
- **Neo4j**（默认 7474）：HTTP 事务接口 `/db/{database}/tx/commit`；Basic Auth；只读 Cypher 过滤；`database_info`、`list_labels`、`list_relationship_types`、`list_property_keys`、`sample_nodes`、`read_cypher`。

#### Register & Config MCP（`/api/register-config`）

- **etcd**（默认 2379）：
  - v3 JSON gateway；
  - 支持 API Token，或用户名密码先调用 `/v3/auth/authenticate` 获取 token；
  - 工具：`cluster_status`、`list_members`、`get_key`、`list_keys`；
  - key/value 使用 base64 编解码；`list_keys` 用前缀 range_end 算法，限制最多 200 条。
- **ZooKeeper**（默认 2181）：
  - 原生 TCP 4lw 命令，仅允许 `ruok`、`srvr`、`mntr`、`conf`；
  - 支持多节点地址校验；实际请求首个节点；
  - 工具：`server_health`、`server_status`、`server_monitor`、`server_conf`；
  - 错误提示会说明「可能未开启 4lw 命令白名单」。
- **Nacos**（默认 8848）：
  - 支持用户名密码登录 `/v1/auth/login` 获取 `accessToken`，也支持直接传 token；
  - 兼容 base URL 已带 `/nacos` 前缀的情况；
  - 工具：`cluster_info`、`list_namespaces`、`list_services`、`describe_service`、`list_instances`、`list_configs`、`get_config`；
  - 配置列表不返回完整 content，只返回长度；`get_config` 截断到 20000 字符。
- **Consul**（默认 8500）：
  - 支持 ACL Token（`X-Consul-Token`）；
  - 工具：`cluster_status`、`list_services`、`service_instances`、`service_health`、`list_kv`、`get_kv`；
  - KV 值从 base64 解码为 UTF-8 并截断；404 在列表场景返回空数组，在单 key 场景返回 `found: false`。

### 5.6 第六阶段：UI、i18n、SEO 与文档

远程套件 UI 通过通用组件 `RemoteMcpPanel` 复用：

- 端点显示与复制；
- 引擎选择；
- URL / Host / Port / User / Password / Token / Database（按引擎元数据动态显示）；
- SSL 开关；
- 连接串 / 环境变量片段生成；
- 工具清单（点击填入 Playground）；
- Playground：JSON arguments 输入、执行、耗时、结果 / 错误展示。

套件页与 Market 改造：

- `McpSuitePage` 支持 5 个套件的导航切换；
- `McpMarketPage` 改为数据驱动渲染 5 张卡片，统计引擎总数与工具数；
- 新增 3 个路由页 `mq.tsx`、`vector.tsx`、`register-config.tsx`，都带 `pageHead`、面包屑与 `CollectionPage` JSON-LD；
- `sitemap.xml` 增加 MCP Market 与全部套件页；
- 中英文 `messages/*.json` 增加全部新文案，注意避免 Paraglide 把 JSON 示例中的花括号误认成占位符；
- 文档同步更新：架构概览、PRD、路线图、开发指南。

---

## 6. Result：实测结果与复盘

### 6.1 最终结果

- **5 套 MCP 套件**：
  - GitHub MCP（`/api/github`）
  - Database MCP（`/api/database`，8 个引擎）
  - MQ MCP（`/api/mq`，4 个引擎）
  - Vector MCP（`/api/vector`，5 个引擎）
  - Register & Config MCP（`/api/register-config`，4 个引擎）
- **21 个引擎**：8 + 4 + 5 + 4；
- **上百个只读工具**；
- 目录收敛为 `components/` + 5 个 `*-mcp/` + `shared/`。

### 6.2 验证记录

每次改动后固定执行：

```bash
pnpm exec tsc --noEmit
pnpm exec biome check
pnpm build
```

然后启动 preview 做真实 HTTP 验证：

```bash
pnpm preview --port 4175
```

验证项包括：

1. **页面 SSR**
   - `/projects/mcp` 与 5 个套件页返回 200；
   - 中文与 `/en/...` 英文页面均包含对应套件标题与端点；
   - `/projects/mcp` 包含 5 个套件卡片与 `/api/mq`、`/api/vector`、`/api/register-config`。
2. **安全拦截**
   - Kafka：`127.0.0.1:9092` → 拒绝内网 IP；
   - RabbitMQ：`10.0.0.5` → 拒绝内网 IP；
   - MQTT：`192.168.1.10` → 拒绝内网 IP；
   - Qdrant：`http://localhost:6333` → 拒绝本地主机；
   - etcd / ZooKeeper / Consul：本地或元数据地址 → 拒绝；
   - Neo4j：`bolt://...` → 仅支持 HTTP(S)；
   - Nacos：`ftp://...` → 仅支持 HTTP(S)。
3. **只读约束**
   - Neo4j `CREATE (n:Test) RETURN n` → 「仅支持只读 Cypher 查询」；
   - 未知 MQ 类型 → 列出支持类型。
4. **驱动可用性**
   - 用公网域名触发真实连接路径，确认错误是网络 / 超时，而不是 `Cannot find module`：
     - Kafka → `Connection timeout`（8 秒内返回，无重试拖长）；
     - MQTT → `connack timeout`；
     - RabbitMQ / ChromaDB / Neo4j → fetch timeout / 网络错误；
     - ZooKeeper → `ZooKeeper 连接超时`；
   - 直接 `node -e "import('kafkajs') / import('mqtt')"` 验证导出。
5. **元信息**
   - `sitemap.xml` 包含 `/projects/mcp` 与 5 个套件路径；
   - `GET /api/mq` 返回 405 且 `Allow: POST, OPTIONS`，`OPTIONS` 返回 204。

### 6.3 踩过的坑

1. **原文件平铺导致维护困难**：重构时全局替换 import 后，仍有个别相对路径（如 `activity-chart.tsx` 里的 `./server`）需要手动改为 `../github-mcp/server`；重构后必须跑一次 `tsc` 兜底。
2. **用户 Token 的 403 处理**：一开始所有错误都透出，导致组织权限不足时整个列表失败；改为 401 透出、其余回退。
3. **Kafka 默认重试拖长超时**：不设置 `retry: { retries: 0 }` 时，不可达 broker 会持续重试，preview 下 curl 超过 16 秒仍无响应。
4. **Paraglide 占位符**：消息 JSON 里的裸 `{...}` 会被当成参数占位符，因此示例尽量写成 `key=value`，确需占位则显式定义参数。
5. **React Compiler**：`useM()` 需要 `"use no memo"` + `useMemo` 显式依赖 locale，否则文案不会更新（见另一篇 i18n 文章）。
6. **Serverless 场景的连接管理**：任何长连接或无限重连都会在函数实例回收前持续占用资源；所有客户端都要关闭重试与自动重连，并在 `finally` 中断开。
7. **驱动缺失与连接失败混淆**：验证时要区分错误文本，不能只看「有错误返回」。
8. **ZooKeeper 4lw 默认未开启**：很多生产集群只开放部分 4lw 命令，返回空响应时要给出明确提示。

---

## 7. 可复用的 MCP 开发 SOP

下面这套 SOP 是做完 5 套件后沉淀出来的，适用于「在自己的全栈项目里新增一个 MCP 套件」。

### Step 1：判断是否真的需要 MCP

先问四个问题：

- 这是只读 / 可参数化的查询能力吗？
- 外部客户端或 AI 代理会反复使用它吗？
- 结果能控制在合理大小吗？
- 失败时能降级 / 返回明确错误吗？

如果答案是否定的（例如强事务写操作、需要长连接实时推送、需要复杂多步交互），优先做成普通页面、Server Function 或专门后端，不要硬塞进 MCP。

### Step 2：能力建模与工具卡片

为每个引擎填写一张「工具设计卡片」：

| 字段 | 示例 |
| --- | --- |
| 引擎 | Qdrant |
| 连接方式 | HTTP，默认 6333，API Key 可选 |
| 只读工具 | list_collections / collection_info / scroll_points / count_points / search_points |
| 参数 | collection、limit、filter、vector |
| 输出上限 | 列表 200，搜索 50，payload 截断 |
| 鉴权 | `api-key` Header 或 Basic |
| 错误场景 | 连接失败、401、collection 不存在、非法向量 |
| 测试用例 | 私有 host、错误 scheme、未知 tool、正常路径 |

统一的工具 metadata 结构：

```ts
interface RemoteToolInfo {
  name: string;
  description: string;
  descriptionEn: string;
}
```

### Step 3：安全评审清单

新增任何远程套件前，逐项确认：

- [ ] 连接地址经过 `assertHostAllowed`；
- [ ] URL / host / 多 broker / SRV 记录都逐主机校验；
- [ ] 协议 scheme 白名单；
- [ ] 端口范围校验；
- [ ] 用户凭据只存在请求生命周期内，不写日志；
- [ ] 所有工具只读，写路径在代码层被拒绝；
- [ ] 每请求超时；
- [ ] 每次调用独立连接并在 finally 断开；
- [ ] 输出上限 / 截断；
- [ ] 错误信息不泄露凭据；
- [ ] 限流；
- [ ] 公网 SDK 依赖动态 import，不进入客户端包。

### Step 4：目录与代码模板

```text
xxx-mcp/
  tools.ts      # 引擎元数据 + 工具清单（纯数据，可被客户端引用）
  remote.ts     # 连接校验 + 执行器（仅服务端）
  panel.tsx     # 使用 RemoteMcpPanel
routes/api/(mcp)/xxx.ts   # createRemoteMcpHandlers + 动态 import
routes/projects/mcp/xxx.tsx  # 套件页 + SEO
```

工具描述写「中文 + English」两份，保持 UI 与文档一致。

### Step 5：验证矩阵

每次新增或修改套件，至少验证：

1. `pnpm exec tsc --noEmit`
2. `pnpm exec biome check`
3. `pnpm build`
4. preview 页面 SSR 200（中英文）
5. 私有 IP / localhost / 内网域名拒绝
6. 协议不匹配拒绝
7. 未知类型 / 未知工具拒绝
8. 写操作拒绝（如适用）
9. 公网不可达地址触发真实驱动路径（确认不是模块缺失）
10. GET 405 / OPTIONS 204
11. sitemap 与 SEO head

### Step 6：上线前检查

- [ ] 新增依赖用 `pnpm add`，并说明用途；
- [ ] 更新 `.env.example`（如需要）；
- [ ] 更新 `docs/`（架构、PRD、路线图、开发指南）；
- [ ] 更新 `messages/zh-CN.json` 与 `messages/en.json`；
- [ ] 重新构建生成 `src/paraglide/*` 与 `src/routeTree.gen.ts`；
- [ ] 重启 dev / 重新部署；
- [ ] 不在仓库中提交任何真实 Token / 连接串。

---

## 8. 常见反模式

写得越久，越觉得下面这些坑很常见：

1. **把站点所有者 Token 直接给 MCP 用**：短期方便，长期是安全事故。
2. **把数据库驱动静态导入到客户端组件**：构建体积爆炸，甚至构建失败。
3. **只校验 URL 字符串，不做 DNS 解析**：域名可以解析到内网。
4. **忽略 IPv6、CGNAT、云元数据地址**：只拉黑 `127.0.0.1` / `192.168.*` 不够。
5. **忽略重定向与 DNS rebinding**：校验通过不代表最终连接目标安全（我当前实现仍在加固清单中）。
6. **工具返回全量数据**：模型上下文不是无限大的。
7. **一个万能工具**：`execute_sql` / `run_anything` 很难做安全边界，也不利于模型选择。
8. **错误信息直出上游原文 + 连接串**：可能泄露凭据与内网结构。
9. **无限流、无超时、无重试上限**：Serverless 会被一个慢连接拖住。
10. **只做 UI 不做文档**：客户端接入说明（`.mcp.json`、Header、Token 获取步骤）同样是产品的一部分。
11. **文档写「只读」但代码提供写工具**：安全声明必须与实现一致。
12. **平铺目录**：套件多了之后维护成本呈指数上升，提前按功能分组。

---

## 9. 下一步：还值得继续做的深度改造

写完这五套，并不意味着 MCP 部分「完成了」。我认为接下来最有价值的方向是：

1. **远程套件标准化为完整 MCP Server（薄封装已完成，继续补全参数 Schema）**
   - 已用官方 SDK 包装现有执行器，5 个套件都能直接进入 `.mcp.json`；
   - 已支持 `tools/list` 与引擎对应的工具清单；
   - 下一步为每个工具补全参数级 JSON Schema，让模型更准确地填写 arguments。
2. **Schema 验证升级**
   - 目前多数参数校验是手写的；
   - 可用 zod 定义每个工具的 arguments schema，并同时导出 MCP inputSchema 与 UI 表单提示。
3. **安全加固**
   - `fetch` 禁止或校验重定向；
   - 固定 DNS 解析结果，降低 rebinding 风险；
   - 生产级分布式限流（Redis / 网关）；
   - 错误日志脱敏与审计。
4. **真实引擎集成测试**
   - 用 Docker Compose 起最小实例：Postgres、MySQL、Redis、MongoDB、Kafka、RabbitMQ、Qdrant、Neo4j、etcd、Consul、Nacos 等；
   - 做契约测试，而不只是「连接失败路径」测试。
5. **可观测性**
   - 按套件 / 工具统计调用次数、错误率、耗时；
   - 注意不记录 connection 与凭据；
   - 为 Playground 显示更清晰的上游错误分类。
6. **输出安全**
   - 明确工具输出是不可信数据；
   - 对超长字段、二进制内容、HTML 内容做更细致的裁剪与转义提示。

---

## 10. 结语

回头看，这个项目里写 MCP 的过程，其实是一个不断回答「边界在哪里」的过程：

- **能力边界**：只读、只提供明确的查询工具；
- **安全边界**：用户凭据与站点凭据隔离、拒绝内网、只读守卫、输出预算；
- **协议边界**：GitHub 用标准 SDK，远程连接套件先统一传输层，再考虑薄封装；
- **代码边界**：按套件目录拆分，公共层下沉，动态 import 隔离服务端依赖；
- **体验边界**：Market、套件页、Playground、Token 指南、中英文文案、SEO 与文档一起交付。

如果要用一句话总结这次实践的 SOP：

> 先把「不能做什么」写清楚并用代码守住，再把「能做什么」设计成模型易用的工具，最后才考虑协议和 UI 的包装。

这套顺序反过来，就会先做出一个看起来很酷、但不敢给别人用的 demo。

---

### 附录：相关代码位置

- 共享层：`src/features/projects/shared/`
- 套件实现：`src/features/projects/{github,database,mq,vector,register-config}-mcp/`
- MCP 页面：`src/features/projects/components/mcp/`
- 服务端路由：`src/routes/api/(mcp)/`
- 套件页面：`src/routes/projects/mcp/`
- 文案：`messages/zh-CN.json`、`messages/en.json`
- 文档：`docs/architecture/overview.md`、`docs/guides/development.md`、`docs/product/prd.md`、`docs/product/roadmap.md`
