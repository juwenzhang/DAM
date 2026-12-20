---
slug: mcp-tool-protocol-design-star
title: MCP 工具协议怎么设计：从 JSON 信封、Header 连接信息到 arguments.connection 的实战复盘
description: 以 DAM 的 5 套 MCP 套件为真实样本，按 STAR 法则复盘工具协议的设计与迭代：双模端点分流、按请求动态传连接、引擎前缀工具名、参数 Schema、错误语义、Token 隔离与验证方法，并沉淀一套可复用的 MCP 工具协议设计清单。
date: 2026-12-20
tags: [mcp, protocol-design, tool-schema, tanstack-start, typescript, star]
coverImage: /blog-covers/mcp-tool-protocol-design-star.webp
---

# MCP 工具协议怎么设计：从 JSON 信封、Header 连接信息到 arguments.connection 的实战复盘

前一篇 MCP 实践文章记录的是「怎么把 5 套工具套件搭起来」。这一篇只聚焦一个更窄、但更影响长期体验的问题：**MCP 工具协议本身应该怎么设计**。

起因很具体。远程套件第一版标准化时，我把数据库连接 JSON 塞进了请求头 `X-Dam-Connection`，看起来能跑；但用了一圈之后发现，连接地址被写死在客户端配置里、密码进了 `.mcp.json`、`tools/list` 也强依赖这个 Header。于是我们推翻重来，把连接信息改成每次 `tools/call` 动态传入的 `arguments.connection`，并顺手补齐了错误语义、工具命名、Schema 和配置示例。

下面按 STAR 法则复盘这次真实的协议设计迭代。

## STAR 总览

| 阶段 | 内容 |
| --- | --- |
| **Situation** | DAM 已有 GitHub MCP 与 4 套远程只读 MCP 套件；远程套件最初是给 Playground 用的 JSON 信封接口；第一次标准化尝试把连接信息放进 `X-Dam-Connection` 请求头，暴露出配置写死、密码入配置文件、工具重名与 Schema 模糊等问题 |
| **Task** | 在同一个端点上同时支持标准 MCP 与原有 JSON 信封；客户端配置只保留 URL；连接信息随每次调用动态传入；工具名可跨引擎唯一；错误能指导模型下一步；凭据与只读边界不退化 |
| **Action** | 设计双模请求分流；用 `McpServer` + 无状态 Streamable HTTP 承载标准协议；工具名加引擎前缀；用 `arguments.connection` 替代请求头并做类型校验与规范化；完善 GitHub 请求级 Token 与占位符校验；让 UI 配置示例由同一份连接数据生成；用 preview + curl 逐项验证 |
| **Result** | 5 套件接入同一套协议风格；4 套远程套件共 21 个引擎、173 个只读工具，GitHub 8 个工具；客户端 `.mcp.json` 只含端点；连接可在对话中动态切换；旧 Playground 不受影响；Biome / tsc / build 与接口实测全部通过 |

---

## 1. Situation：第一版协议是在什么背景下长出来的

DAM 是一个 TanStack Start 全栈个人站点，服务端路由在 Vercel Serverless 上运行。项目里有 5 套 MCP 工具：

- GitHub MCP；
- Database MCP：PostgreSQL、MySQL、MariaDB、SQL Server、MongoDB、Redis、Elasticsearch、ClickHouse；
- MQ MCP：Kafka、RabbitMQ、Pulsar、MQTT；
- Vector & Graph MCP：Qdrant、Milvus、Weaviate、ChromaDB、Neo4j；
- Register & Config MCP：etcd、ZooKeeper、Nacos、Consul。

GitHub 套件一开始就用官方 `@modelcontextprotocol/sdk`，是标准 MCP：

```text
POST /api/github
Authorization: Bearer <用户自己的 GitHub Token>
→ WebStandardStreamableHTTPServerTransport
→ McpServer 注册的 get_repo / list_commits / get_readme ...
```

另外 4 套远程套件的第一版目标更朴素：先让页面 Playground 能调通只读工具。所以它们共用了一个自定义 JSON 信封：

```json
{
  "connection": {
    "type": "postgres",
    "url": "postgres://user:pass@host:5432/db"
  },
  "tool": "list_tables",
  "arguments": {
    "schema": "public"
  }
}
```

响应统一为：

```json
{
  "content": [{ "type": "text", "text": "..." }],
  "isError": false
}
```

这个设计在 Playground 里很顺手：前端表单拼出 `connection`，把工具名和参数一起 POST 到 `/api/database`，服务端校验公网主机、SSRF、只读语句后执行。执行器 `runDatabaseTool`、`runMqTool`、`runVectorTool`、`runRegisterConfigTool` 也因此和协议解耦。

但到了「让标准 MCP 客户端也能接入」这一步，问题出现了。

### 1.1 第一次标准化：把连接放进 Header

最初的薄封装方案是：同一个路由同时接 JSON 信封和 MCP 请求，MCP 请求通过 `X-Dam-Connection` 请求头传连接 JSON：

```json
{
  "mcpServers": {
    "dam-database": {
      "type": "http",
      "url": "https://dam.luhanxin.com/api/database",
      "headers": {
        "X-Dam-Connection": "{\"type\":\"postgres\",\"url\":\"postgres://user:pass@host:5432/db\"}"
      }
    }
  }
}
```

它确实能跑通 `initialize`、`tools/list`、`tools/call`，但很快暴露出四个结构性问题：

1. **连接被写死在客户端配置里**：想从测试库切到生产库、从本地 Postgres 切到 Qdrant，只能改 `.mcp.json` 再重启客户端，完全没有「动态目标」的概念。
2. **密码进了配置文件**：连接串里的密码出现在 `.mcp.json` 或 CLI 命令历史里，稍不注意就可能被提交到 Git。
3. **`tools/list` 依赖连接头**：服务端要先解析 Header 才知道该注册哪一类引擎的工具；没有 Header 连 `initialize` 都过不了，客户端无法先连上再决定要查什么。
4. **工具重名与发现性差**：不同数据库都有 `db_info`、`list_tables`，MQ 不同引擎也有同名工具；只暴露当前连接的工具，模型不知道同一端点还支持哪些能力。

还有一次真实的踩坑来自 GitHub MCP：用户把 `${GITHUB_TOKEN}` 写进 CodeBuddy 配置，客户端没有展开环境变量，把字面量 `${GITHUB_TOKEN}` 发给了服务端。旧校验只检查「非空、无空白、长度 ≤ 512」，于是它被当成合法 Token 发给 GitHub，最终返回一条很迷惑的 `Bad credentials - https://docs.github.com/rest`。

这两件事放在一起，让我意识到问题不只是 bug，而是协议分层没有想清楚。

---

## 2. Task：这次协议设计要满足什么

目标可以写成 7 条：

1. **标准协议可用**：4 个远程端点支持标准 MCP Streamable HTTP（无状态 JSON 模式），能被 Claude Code / Cursor 等客户端直接添加。
2. **旧入口不破坏**：页面 Playground 继续使用原 JSON 信封，不需要迁移。
3. **配置只含端点**：`.mcp.json` / `claude mcp add` 里不再写死连接地址和密码。
4. **连接动态传入**：目标连接作为每次 `tools/call` 的 `arguments.connection` 传入；支持对象和连接 URL 字符串；服务端不落库。
5. **工具可发现、可区分**：一个端点暴露所有引擎的工具，工具名必须跨引擎唯一，`tools/list` 不依赖任何连接信息。
6. **错误能指导下一步**：缺少连接、类型不匹配、参数非法、上游失败都要给出模型和人都能读懂的错误。
7. **安全边界不退化**：仍然只读、仍然拒绝本地 / 内网地址、仍然动态加载服务端驱动、仍然不消耗站点所有者 Token。

验收标准不只是「页面能打开」，还要包括：`biome`、`tsc`、`pnpm build` 通过，以及在 preview 上用 curl 实测协议各阶段。

---

## 3. Action：协议怎么一步步落地

### 3.1 双模端点：同一个 POST 自动分流

第一件事是让旧 JSON 信封和标准 MCP 共存在同一个路由里。`createRemoteMcpHandlers` 只读取一次请求体，然后按 `jsonrpc` / `method` 字段判断：

```ts
const body = rawBody ? JSON.parse(rawBody) : null;

if (isMcpBody(body)) {
  // 标准 MCP：initialize / tools/list / tools/call
  return await handleMcpRequest(request, body);
}

// 旧 JSON 信封：{ connection, tool, arguments }
const result = await options.run(
  envelope.connection,
  envelope.tool,
  envelope.arguments,
);
return jsonResponse(200, result);
```

`isMcpBody` 的判断刻意保持简单：对象里出现 `jsonrpc === "2.0"` 或字符串 `method` 就按 MCP 处理；旧信封没有这两个字段，不会误判。

MCP 分支在运行时才动态导入 SDK 和传输层：

```ts
const [{ McpServer }, { WebStandardStreamableHTTPServerTransport }] =
  await Promise.all([
    import("@modelcontextprotocol/sdk/server/mcp.js"),
    import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"),
  ]);

const server = new McpServer({ name: options.serverName, version: "1.0.0" });
// 注册工具...

const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined,
  enableJsonResponse: true,
});
await server.connect(transport);
try {
  return await transport.handleRequest(request, { parsedBody: body });
} finally {
  await server.close().catch(() => {});
}
```

几个关键选择：

- `sessionIdGenerator: undefined`：无状态模式，适配 Serverless，不维护会话；
- `enableJsonResponse: true`：直接返回 JSON，不走 SSE，curl 和普通 HTTP 客户端都好调试；
- 复用已经解析好的 `parsedBody`：避免重复读取请求体；
- 每次请求创建并关闭 `McpServer`：和 GitHub 端点的做法一致，简单可靠；
- 路由层统一做每 IP 每分钟 20 次的内存限流，GET 返回 JSON-RPC 405，OPTIONS 返回 204 并带 CORS 头。

### 3.2 连接信息从 Header 改到 `arguments.connection`

这是这次重构的核心。用户反馈很直接：**「Header 中设置死了连接的 URL，这个应该作为参数来做，因为连接是动态的」**。

新的调用方式变成：

```json
{
  "name": "postgres_list_tables",
  "arguments": {
    "connection": {
      "type": "postgres",
      "url": "postgres://user:pass@host:5432/db"
    }
  }
}
```

也支持直接传连接 URL 字符串：

```json
{
  "name": "kafka_cluster_info",
  "arguments": {
    "connection": "kafka://broker.example.com:9092"
  }
}
```

服务端用 Zod 定义工具输入：

```ts
const connectionArgSchema = z.union([
  z.looseObject({
    type: z.string().optional(),
    url: z.string().optional(),
    host: z.string().optional(),
    port: z.union([z.number(), z.string()]).optional(),
    user: z.string().optional(),
    password: z.string().optional(),
    apiKey: z.string().optional(),
    database: z.string().optional(),
    ssl: z.boolean().optional(),
  }),
  z.string(),
]);

const toolInputSchema = z.looseObject({
  connection: connectionArgSchema,
});
```

这里有几个细节：

1. **顶层用 `z.looseObject`**：除了 `connection` 外，不同工具的参数（`schema`、`table`、`topic`、`collection` 等）原样透传，不让协议层抢执行器的校验职责。
2. **`connection` 标为必填**：MCP SDK 在 `tools/call` 前就会校验；缺失时会返回清晰的参数校验错误。Schema 里的 `describe` 也直接告诉模型每次调用都要带连接。
3. **支持对象和字符串**：模型有时会传结构化对象，有时只给一条 URL；服务端两种都接受，减少无谓失败。
4. **`connection.type` 必须匹配工具引擎**：工具名已经决定引擎，例如 `postgres_list_tables` 只能配 `type: "postgres"`。如果传了 `mysql`，直接返回：

   ```text
   connection.type "mysql" does not match tool engine "postgres".
   Use the mysql_* tools for that engine.
   ```

5. **规范化在进入执行器之前完成**：`port` 字符串转整数、`ssl` 的 `"true"` / `"false"` 转布尔、缺省 `type` 自动补成当前引擎；然后从参数里拆出 `connection`，其余字段传给原有执行器。

```ts
const { connection: rawConnection, ...toolArgs } = args;
const resolved = resolveConnection(rawConnection, engine);
if (!resolved.connection) {
  return { content: [{ type: "text", text: resolved.error }], isError: true };
}
const result = await options.run(resolved.connection, info.name, toolArgs);
```

这样原有 `runDatabaseTool` 等执行器完全不需要改签名，协议只做翻译。

### 3.3 工具命名：用引擎前缀解决重名和发现性

一个端点要暴露所有引擎的工具，就必须解决重名问题。最终采用 `<engine>_<tool>` 的命名：

| 套件 | 示例工具名 |
| --- | --- |
| Database | `postgres_list_tables`、`mysql_describe_table`、`mariadb_db_info`、`redis_redis_dbsize` |
| MQ | `kafka_cluster_info`、`rabbitmq_list_queues`、`pulsar_topic_stats`、`mqtt_sample_messages` |
| Vector & Graph | `qdrant_list_collections`、`milvus_search_vectors`、`neo4j_read_cypher` |
| Register & Config | `etcd_cluster_status`、`zookeeper_four_letter_cmd`、`nacos_list_services`、`consul_list_services` |

注册时遍历工具元数据即可：

```ts
for (const [engine, tools] of Object.entries(options.toolsByEngine)) {
  for (const info of tools) {
    server.registerTool(
      `${engine}_${info.name}`,
      {
        title: `${engine} ${info.name}`,
        description: `[${engine}] ${info.description}`,
        inputSchema: toolInputSchema,
      },
      // handler...
    );
  }
}
```

好处是直接的：

- `tools/list` 不需要先知道用户想连哪个库，可以一次列出当前套件的全部工具；
- 模型选择工具时就能看到引擎，比如 `postgres_list_tables` 和 `mysql_list_tables` 不会混淆；
- 工具描述带 `[engine]` 前缀，列表里一眼能分辨。

实测 `tools/list` 返回规模：

- Database：8 个引擎，103 个工具；
- MQ：4 个引擎，24 个工具；
- Vector & Graph：5 个引擎，25 个工具；
- Register & Config：4 个引擎，21 个工具。

远程套件合计 21 个引擎、173 个只读工具；加上 GitHub 套件的 8 个工具，一共 181 个工具。

### 3.4 Schema 的诚实边界

`tools/list` 实际返回的单个工具结构大致是：

```json
{
  "name": "mariadb_db_info",
  "title": "mariadb db_info",
  "description": "[mariadb] 数据库类型、连接模式、版本与当前库（不含密码）。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "connection": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "type": { "type": "string" },
              "url": { "type": "string" },
              "host": { "type": "string" },
              "port": { "type": ["number", "string"] },
              "user": { "type": "string" },
              "password": { "type": "string" },
              "apiKey": { "type": "string" },
              "database": { "type": "string" },
              "ssl": { "type": "boolean" }
            }
          },
          { "type": "string" }
        ]
      }
    }
  }
}
```

必须诚实说明：**当前只有 `connection` 的结构是明确的，具体工具参数还是宽松对象**。比如 `postgres_list_tables` 的 `schema`、`limit` 并没有在 JSON Schema 里逐一列出，而是保留在工具描述和执行器校验里。

这是分阶段取舍的结果：

- 先把最关键的、所有工具共用的 `connection` 契约定清楚；
- 不在协议层重复实现上百个工具的参数校验，避免和现有执行器逻辑漂移；
- 下一步的明确方向是按工具补 zod arguments schema，同时导出 MCP inputSchema 与 UI 表单提示。

写协议设计文章不能假装自己已经完成了一切。把缺口说清楚，比给出一个「看起来完整但其实没验证」的 Schema 更有价值。

### 3.5 错误语义：让模型知道下一步该做什么

统一响应结构继续沿用 MCP 的 tool result：

```ts
return {
  content: result.content.map((item) => ({
    type: "text" as const,
    text: item.text,
  })),
  ...(result.isError ? { isError: true } : {}),
};
```

不同层次的错误走不同出口：

- **协议层错误**：非法 JSON 返回 400 + JSON-RPC Parse error；GET 返回 405 JSON-RPC error；限流返回 429；
- **参数层错误**：缺少 `connection` 由 Schema 校验拦截，返回 `MCP error -32602 ... Invalid input at connection`；
- **连接语义错误**：引擎不匹配、缺少连接对象，返回 `isError: true` 的文本结果，直接说明原因；
- **执行层错误**：主机无法解析、权限不足、连接超时，由执行器 `operationErrorResult` 截断后返回，仍是 `isError: true`。

实测几个真实返回：

```text
tools/call postgres_list_tables + 假主机
→ content[0].text: "无法解析主机: db.example.com", isError: true

tools/call postgres_list_tables + connection.type=mysql
→ content[0].text: connection.type "mysql" does not match tool engine
  "postgres". Use the mysql_* tools for that engine., isError: true

legacy JSON 信封 /api/vector
→ {"content":[{"type":"text","text":"无法解析主机: q.example.com"}],"isError":true}
```

错误信息的原则只有一条：**读的人（模型或开发者）要能据此决定下一步**。`Invalid input at connection` 虽然简短，但配合 Schema 里的描述，模型知道要补一个连接对象；引擎不匹配则直接告诉它该换哪个 `xxx_*` 工具。

### 3.6 安全边界没有因为改协议而放松

连接从 Header 移到 `arguments.connection` 后，服务端仍然不保存它：

- 每次 `tools/call` 独立建立连接，执行完即释放；
- 仍然经过 `shared/remote-network.ts` 的公网校验：拒绝 localhost、私网、链路本地、CGNAT、云元数据域名和不安全的 `.local` / `.internal` 域名；
- 域名会做 DNS 解析，任何一个解析结果落在内网都拒绝；
- 仍然只提供只读工具，写 SQL、写 Cypher、发送 MQ 消息、改配置等能力不暴露；
- 驱动仍然按需动态导入：数据库驱动和 MQ 客户端只在服务端路由执行路径中加载，不进客户端包；
- 工具调用超时、输出上限和只读守卫都留在执行器里，协议层不改变这些边界。

一个副作用是：客户端配置文件变干净了，但模型在调用时仍然需要拿到连接信息。这符合「连接是用户主动提供的运行参数」的模型；工具结果和错误信息也会避免回显密码。

### 3.7 GitHub MCP：为什么 Token 还是放 Header

远程套件的 target 是动态的，所以连接放 `arguments.connection`；但 GitHub MCP 的能力是站点固定的一小组查询，不需要每次换目标，只有「以谁的身份查询」是动态的。所以 GitHub 的设计仍然是把认证放请求头：

```text
Authorization: Bearer <GitHub Token>
或
X-GitHub-Token: <GitHub Token>
```

请求进入 `/api/github` 后：

1. `parseGithubRequestToken` 解析并校验 Token；
2. `runWithGithubRequestAuth` 用 `AsyncLocalStorage` 创建请求级 Octokit；
3. 工具 handler 全部走请求级上下文，不会消耗站点环境变量里的 `GITHUB_TOKEN`；
4. 请求级调用禁用全局缓存，避免不同用户之间串数据；
5. GitHub 返回 401 时直接透出错误，其余 403 等情况回退公开客户端。

前文提到的 CodeBuddy 问题也在这里修掉了：如果 Token 是 `${GITHUB_TOKEN}` 或 `$GITHUB_TOKEN` 这类未展开的占位符，服务端现在直接返回 401：

```text
Unresolved GitHub token placeholder detected.
Your MCP client did not expand the environment variable (such as GITHUB_TOKEN);
replace the placeholder with a real GitHub token in the client config,
or configure the variable in the client's environment, then restart the client.
```

这条错误能让人立刻意识到问题在客户端配置，而不是去怀疑 GitHub Token 本身。**认证头解析失败要明确说「头里带了什么形状的非法值」**，这比让上游 API 返回一个笼统的 401 有用得多。

### 3.8 页面配置示例：不要展示一份连不上的配置

协议改了，页面文案和配置示例也必须一致。之前的套件页面只展示 Endpoint；后来补上了与 GitHub MCP 页面一致的配置区：

- `.mcp.json`：只有 `type` 和 `url`；
- `Claude Code CLI`：一条不含 Header 的 `claude mcp add`；
- `tools/call 参数示例`：根据当前引擎和表单里的连接对象实时生成，例如：

```json
{
  "name": "postgres_db_info",
  "arguments": {
    "connection": {
      "type": "postgres",
      "url": "postgres://db.example.com:5432/database"
    }
  }
}
```

这些示例由共享组件 `client-config.tsx` 生成，Database 面板和通用远程面板传入同一个 `connection` 状态，所以切换引擎或修改主机时，示例会跟着变。

这里还踩了一个小坑：Paraglide 的消息文案会把裸的 `{...}` 识别成消息参数。最初在说明文案里写了 JSON 示例 `{"type":"postgres"}`，结果生成的消息函数需要参数，`tsc` 报 `Expected 1-2 arguments, but got 0`。后来把文案改成 `type=postgres`、`url=postgres://...` 的表述，`{...}` 只保留在代码块里。**i18n 文案里放示例时，避免裸花括号**。

### 3.9 验证：协议设计要靠 curl 实测，不只靠页面

这次每次改动后都跑了同一套验证：

```bash
pnpm exec biome check
pnpm exec tsc --noEmit
pnpm build
pnpm exec vite preview --port 4173
```

然后用 curl 直接打协议：

```bash
# 1. 不携带任何认证头/连接头，直接 initialize
curl -s -X POST http://localhost:4173/api/database \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

返回：

```json
{
  "result": {
    "protocolVersion": "2025-06-18",
    "capabilities": { "tools": { "listChanged": true } },
    "serverInfo": { "name": "dam-database", "version": "1.0.0" }
  },
  "jsonrpc": "2.0",
  "id": 1
}
```

继续验证：

- `tools/list` 不带头返回 103 个 Database 工具，工具名带引擎前缀，`inputSchema.properties.connection` 存在；
- `tools/call` 传对象连接、字符串连接都能进入执行器（用不存在的域名验证返回「无法解析主机」而不是协议错误）；
- `connection.type` 与工具引擎不一致时返回明确的 `xxx_*` 指引；
- 旧 JSON 信封请求仍然返回原有 `{ content, isError }`；
- 4 个页面与中英文 SSR 都渲染出新配置示例；
- GitHub 端点对 `${GITHUB_TOKEN}` 占位符返回 401 明确提示。

这些测试之所以有价值，是因为它们覆盖了「页面看起来正常但协议其实不通」的情况，尤其是无头 `initialize`、动态连接参数和旧入口兼容。

---

## 4. Result：最终结果与复盘

### 4.1 结果

- **5 套 MCP 套件统一了协议风格**：GitHub 用标准 Streamable HTTP + 请求头认证；4 套远程套件用标准 Streamable HTTP + `arguments.connection` 动态连接，同时兼容旧 JSON 信封。
- **客户端配置只剩端点**：不再把连接地址和密码写进 `.mcp.json`，切换目标只需要在对话里换 `connection` 参数。
- **工具可发现**：一个端点暴露全部引擎的工具，21 个引擎、173 个远程只读工具都可以从 `tools/list` 看到；工具名带引擎前缀，避免重名。
- **错误可行动**：占位符 Token、引擎不匹配、缺少连接、无法解析主机等错误都有明确的下一步提示。
- **安全边界保持**：每次调用独立连接、不落库、拒绝内网、只读、动态导入服务端驱动。
- **文档与页面同步**：MCP Market、4 个套件页、`docs/guides/development.md`、架构总览和实践文章都更新了。
- **验证通过**：`biome`、`tsc --noEmit`、`pnpm build` 通过；preview 下 curl 与 SSR 实测通过。

### 4.2 这次真正学到的几件事

1. **认证和目标是两类信息**：认证（你是谁）放 Header，目标（连哪个库/集群）放工具参数。把目标塞进 Header，会让客户端配置变成静态快照。
2. **协议层只做契约，不抢执行器的职责**：连接结构、引擎匹配、参数透传由协议层处理；SSRF、只读、超时、输出预算继续留在执行器里，避免重复实现和安全漂移。
3. **工具命名是模型 UX 的一部分**：`postgres_list_tables` 比 `list_tables` 多几个字符，却能让模型在 `tools/list` 里明确区分引擎，减少选错工具的概率。
4. **不要给模型看一份假完整的 Schema**：当前参数 Schema 还是宽松对象，就在文章和文档里写清楚，下一步再按工具补齐；假装所有参数都有 Schema 反而会让调试更困难。
5. **i18n 文案和协议示例也会互相影响**：Paraglide 的 `{...}` 参数语法和 JSON 示例冲突，是一个很小但真实的坑。
6. **验证要打协议层**：`initialize`、`tools/list`、`tools/call`、错误路径和旧信封兼容都要用 curl 测，不能只看页面按钮。

### 4.3 还没做完的事

- **工具级 JSON Schema**：目前只有 `connection` 是强约束，具体工具参数还是 loose object；下一步给每个工具补 zod schema，并复用给 UI 表单提示。
- **限流**：当前是进程内 Map，按 IP 每分钟 20 次，在 Serverless 多实例下不是全局一致限流；生产级需要 Redis / KV / 网关。
- **SSRF 残余风险**：HTTP 重定向跟随、DNS rebinding 仍需加固；执行器已有公网校验，但距离生产级代理还有距离。
- **错误脱敏**：上游错误文本已截断，仍应继续检查是否可能带出连接串或凭据。
- **真实引擎集成测试**：目前验证了协议与错误路径，下一步用 Docker Compose 起 PostgreSQL / Redis / Kafka / Qdrant / etcd 等做契约测试。
- **输出预算**：工具返回已有行数与采样上限，但还可以按模型上下文大小做更细的裁剪。

---

## 5. 可复用的 MCP 工具协议设计清单

如果下次再做一个多引擎 MCP，我会按这个顺序检查：

1. **先分清静态能力和动态目标**：固定查询能力用 Header 认证；多目标连接用每次调用的 `arguments.connection`。
2. **决定是否保留旧协议**：如果 Playground / 旧客户端还在用 JSON 信封，按请求体特征分流，别重写执行器。
3. **标准 MCP 先跑无状态 JSON 模式**：`sessionIdGenerator: undefined` + `enableJsonResponse: true`，Serverless 友好也方便 curl 调试。
4. **工具名加引擎前缀**：`<engine>_<tool>`，让 `tools/list` 不依赖连接信息，也避免跨引擎重名。
5. **把连接 Schema 明确写出来**：`connection` 必填，描述里写清每次调用都要传；支持对象和 URL 字符串；校验 `type` 与工具引擎一致。
6. **保留宽松的参数透传层**：协议层先不重复实现所有工具参数校验；后续再按工具补齐 zod schema。
7. **错误分层**：协议错误、参数错误、连接语义错误、执行错误分别给出可行动的提示，统一 `isError: true` 的 tool result。
8. **安全边界放在执行器**：SSRF、只读、超时、输出预算、动态 import 服务端驱动，协议层只做翻译，不做削弱。
9. **让 UI 配置示例和协议同源**：`.mcp.json`、CLI、`tools/call` 示例都从同一个连接状态生成，避免页面展示一份过时甚至连不上的配置。
10. **验证打协议层**：curl 测 `initialize` / `tools/list` / `tools/call` / 错误路径 / 旧入口兼容，再跑 `biome`、`tsc`、`build` 和 SSR 页面检查。

协议设计没有标准答案，但有一条清晰的底线：**让客户端配置尽量稳定，让每次调用尽量明确，让错误尽量能指导下一步，让安全边界始终留在服务端。**
