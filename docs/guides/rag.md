# 知识库 RAG 工作台（工具集）

站点在 Header 的「工具集」下提供 `/tools/rag` 全屏工作台：登录用户可以在工作区（workspace）内配置 RAG 全流程模型与自定义存储、上传文档构建离线知识库、进行 SSE 流式多轮对话，并通过埋点沉淀动态查看评测分析。

## 架构

```text
工具集 /tools → /tools/rag（全屏工作台，隐藏全站 Header / Footer）
  ├─ RAG Chat：SSE 流式多轮会话 + 引用来源 + 检索范围
  ├─ 离线构建：工作区文档上传 / 删除 + 平台知识库索引状态与重建
  ├─ 配置：chat / embedding（必选）与 rerank / judge / queryRewrite / vision / video / audio（可选）+ data-store / vector-store / graph-store
  └─ 评测调参：基于 knowledge_query_logs 动态聚合指标与趋势

文档来源
  ├─ 平台知识库：Post / Project / Experience / SiteProfile / PhotoSet（所有工作区默认引用）
  └─ 工作区知识库：用户上传的 Markdown / TXT / HTML / PDF / DOCX
        │
        ▼
资源画像（resources.ts）：图片 / 扫描 PDF / 视频 / 音频 → 校验对应模型能力，缺少则拦截上传
        │
        ▼
loaders.server.ts 解析块 → chunking.ts 切分 → workspace embedding 模型向量化
        ├─ 平台库：文档元数据 + 默认写入 knowledge_chunks
        ├─ data-store（Postgres）：分块正文、元数据与关键词索引
        ├─ vector-store（pgvector / Qdrant / Milvus / Weaviate / Pinecone）：分块向量
        └─ graph-store（Neo4j）：分块节点与检索词实体关系
        │
问题 → 查询改写（可选）→ 向量 + 关键词 + 图谱召回 → RRF 融合 → rerank（可选）→ topK
        │
        ▼
流式对话（OpenRouter / OpenAI 兼容接口）+ 多轮历史 + 引用 → SSE 事件 meta / citations / delta / done / error
```

## 工作区与权限

- **登录限制**：工作台、Server Functions、SSE 接口与服务端路由全部校验登录态；未登录只看到全屏登录引导。
- **工作区归属**：每个用户默认拥有一个「默认工作区」（最多 10 个），可按工作区隔离上传文档与会话；个人知识库通过 `KnowledgeBase.workspaceId` 归属工作区，服务端在读写前校验 `ownerUserId`。
- **平台知识库**：索引只收录 `status=published` 且 `visibility=public` 的文章，以及 `visible=true` 的项目、经历、站点资料与照片元数据；草稿、待审核、私有文章不会被索引。所有工作区默认都引用平台知识库，可用检索范围切换为仅平台 / 仅当前工作区。
- **配置安全**：模型 API Key 与存储连接串使用 AES-256-GCM 加密保存在 `rag_workspaces.config`；接口只回传脱敏提示（如 `sk-••••5678`），连接串只展示 host。保存与测试模型 / 存储地址时校验公网可达性，拒绝 localhost / 内网 IP 等 SSRF 目标。

## 模型配置

- 必要模型：`chat`（对话）与 `embedding`（向量），缺少任一则工作区未就绪，Chat 与上传会被阻止并引导到配置页。
- 可选模型：`rerank`（兼容 `/rerank` 接口）、`judge`（评测阶段）、`queryRewrite`（检索前改写问题）、`vision`（图片 / 扫描 PDF）、`video`、`audio`。
- 每个角色可单独填写接口地址、模型名、API Key 与（对话类）`temperature`，支持「测试连接」。工作区未自定义时，`chat` / `embedding` 可回退平台环境变量（`OPENROUTER_API_KEY` 与 `EMBEDDING_API_KEY`）。
- 模型供应商预设：配置页每个模型角色可先选择供应商（Claude（Anthropic）/ OpenAI / GPT / DeepSeek / OpenRouter / 硅基流动 / 通义千问 Qwen / 智谱 GLM / Moonshot / 腾讯混元 / Ollama / 自定义），自动填入接口地址与常用模型（可点选模型芯片或手动修改），选择 DeepSeek 或 Claude 作为向量模型时会提示其无 embeddings 接口。
- Claude 原生协议：`baseUrl` 指向 `anthropic.com` 时自动改用 Anthropic Messages API（`/v1/messages`、`x-api-key` + `anthropic-version`），支持非流式补全与 SSE 流式输出，`system` 消息自动拆分，连续同角色消息合并。
- Ollama：预设为 `http://localhost:11434/v1`，模型端点校验允许本地 / 内网地址（如自建 Ollama），存储连接仍保持严格公网校验；模型名按本机已拉取的模型填写。
- 接口地址统一为 OpenAI 兼容风格：`{baseUrl}/chat/completions`、`{baseUrl}/embeddings`、`{baseUrl}/rerank`；自动处理末尾斜杠与已包含完整路径的地址。
- DeepSeek 兼容：`chat` / `judge` / `queryRewrite` 等对话角色可直接填 `https://api.deepseek.com` 或 `https://api.deepseek.com/v1`（兼容其 `deepseek-chat` / `deepseek-reasoner` 的 OpenAI 风格补全与 SSE 流式返回）；DeepSeek 官方暂不提供 embeddings 接口，`embedding` 需另配 OpenAI 兼容服务。
- 测试连接：由服务端发起真实请求且不落库。对话 / 判定 / 改写 / 视觉等角色调用 `/chat/completions`（`Reply with: pong`，`max_tokens=128`、30s 超时，兼容输出思考过程的推理模型）；embedding 调用 `/embeddings` 发送 `ping`；rerank 调用 `/rerank`；失败返回统一提示，DeepSeek embedding 会提示无该接口。

## 上传与资源拦截

- 入口：离线构建面板，支持 md / markdown / txt / html / htm / pdf / docx，单文件上限 3MB（受 Vercel 请求体限制，超限需后续接对象存储直传）。
- 上传前先做资源画像：文档含图片或扫描版 PDF 需要 `vision`，含视频需要 `video`，含音频需要 `audio`。未配置对应模型时直接拦截并返回缺失角色提示；缺少 `embedding` 模型也无法上传建索引。
- 直接上传 mp4 / mp3 等音视频文件目前一律不支持（解析器仅支持上述文档类型），会给出明确提示。
- 上传在请求内同步解析、切分、向量化并写入工作区知识库；失败返回明确错误（为空、类型不支持、超过大小限制、无法提取文本、资源模型缺失等）。
- 平台索引：`pnpm rag:reindex`（完整重建）或主所有者在面板点击「重建平台索引」。内容 hash 与 embedding 模型都未变化会跳过；生产环境建议用脚本或后续交由 worker 异步执行。

## 检索、流式问答与多轮会话

- 召回：向量余弦相似度 + 关键词打分（中文二元组 + 英文单词，标题 / 标题路径 / 正文加权）+ 图谱召回（Neo4j 按检索词命中分块数量排序）各取前 60，经 RRF（k=60）融合（权重：关键词 1.1 / 向量 1 / 图谱 0.9）；配置 `rerank` 时取更多候选并重排，失败自动保留 RRF 结果；配置 `queryRewrite` 时先改写检索查询。
- 多存储路由：平台知识库始终在平台 Postgres 检索；工作区配置 data-store 时关键词过滤、打分与正文回取在该库完成，配置 vector-store 时向量召回走对应适配器，配置 graph-store 时追加图谱召回。外部存储调用失败只记录告警并降级为其余召回，不阻塞回答；正文只对最终入选 chunk 按 id 回取，避免远程 Postgres 下全量正文传输导致的首包延迟。
- SSE：`POST /api/tools/rag/chat` 返回 `text/event-stream`，事件依次为 `meta`（会话 ID、检索模式）、`citations`、`delta`（流式增量的回答内容）、`done`（最终回答、引用、耗时、是否模型回答）与 `error`。客户端断开时中止上游生成。
- 会话：`rag_conversations` / `rag_messages` 保存多轮历史，回答时带上最近若干轮消息作为上下文；支持切换历史会话、新建与删除。
- 渲染：助手回答在客户端复用 Markdown 渲染管线（remark-gfm + rehype-sanitize + 外链 `_blank`），流式过程中 30ms 防抖渲染，代码块带复制按钮；用户消息保持纯文本。
- 降级：对话模型未配置或流式失败时 `chatUsed=false`，直接把最相关片段拼接为回答并返回 `delta`；embedding 失败时降级为纯关键词检索。
- 引用：来源以紧凑胶囊列表展示，含序号、标题、标题路径 / 页码，悬浮显示片段摘要；有原文地址时新标签打开。
- `knowledge_query_logs` 记录每次提问（工作区、用户、问题、范围、回答、引用数、检索模式、是否模型回答、耗时），用于评测面板与调参。

## 评测调参（动态分析）

评测面板分为两个页签：

- **使用分析**：实时聚合 `knowledge_query_logs`，展示总提问数、模型回答率、无引用回答数、检索模式分布、平均 / P95 延迟、平均引用数、近 14 天提问趋势、高频问题与最近提问列表，并给出调参提示。
- **黄金集评测**：在工作区内维护标注用例（问题 + 期望关键词 + 可选参考答案，最多 50 条），选择 `topK`（1–12）、检索范围、是否启用重排模型与查询改写模型，批量运行最多 10 条用例的完整 RAG 问答（不写入使用埋点日志）。每轮实验保存参数、逐题结果与聚合指标（关键词命中率、判定模型平均分、引用覆盖率、模型回答率、平均延迟、失败数），可在历史实验中切换对比。配置 `judge` 模型时自动为每题打分（0–10 分 + 理由）；未配置时仅统计关键词命中率与引用覆盖率。

## 自定义存储

配置页支持由用户提供三类存储，地址加密保存并实际用于工作区索引读写；保存与测试时校验公网主机可达（拒绝 localhost / 内网 IP 等 SSRF 目标）：

- **data-store（Postgres）**：连接串 `postgres(ql)://user:password@host:5432/db`。保存工作区文档的分块正文、标题、标题路径、来源与 embedding（JSONB 兜底）；上传时建表 `dam_rag_chunks` 并替换写入，删除文档 / 工作区时同步清理；关键词检索与正文回取在该库执行。控制面数据（工作区、配置、文档元数据、会话、埋点、评测记录）仍在平台 Postgres，平台知识库也始终使用平台 Postgres。
- **vector-store**：按连接串 scheme 识别驱动：
  - `postgres(ql)://...` → PostgreSQL + pgvector（表 `dam_rag_vectors`，需数据库启用 `CREATE EXTENSION vector`）
  - `qdrant://<apiKey>@host:6333?collection=dam_rag_chunks`（`qdrant+s://` 或 `?tls=true` 使用 HTTPS）；Qdrant Cloud 示例：`qdrant+s://<apiKey>@<cluster-id>.cloud.qdrant.io:6333?collection=dam_rag_chunks`
  - `milvus://<token>@host:19530?collection=dam_rag_chunks`（REST v2，`milvus+s://` 使用 HTTPS，`?db=` 指定库）
  - `weaviate://<user>:<pass>@host:8080?tls=true&apiKey=...`（REST + GraphQL，class `DamRagChunk`）
  - `pinecone://<apiKey>@index-host`（索引需提前创建且维度与 embedding 模型一致）
  - `http(s)://...` 仅保留为连通性探测，不参与索引（Query `?collection=` 可自定义集合名）
- **graph-store（Neo4j）**：`neo4j://user:password@host:7474/db/neo4j`（`neo4j+s://` 走 HTTPS，也兼容 `http(s)://user:password@host`；不支持 `bolt://`）。Neo4j Aura 仅支持 HTTPS 443 与 Query API，连接串填 `https://user:password@<instance-id>.databases.neo4j.io/db/neo4j`；驱动对 Aura 域名直接使用 `/db/neo4j/query/v2`，自建 Neo4j 优先走 `/tx/commit`，旧接口不可用（404/405/410）时自动回退 Query API。上传时写入 `DamChunk` 节点与 `DamTerm` 检索词实体及 `MENTIONS` 关系（每分块最多 40 个检索词），检索时作为第三路召回；删除文档 / 工作区时同步删除图谱节点。
- **写入与降级**：上传时先写平台文档元数据与 data-store，再写 vector-store 与 graph-store；任一步失败会回滚平台文档与已写入的外部数据并返回明确错误（错误信息会抹掉连接串与凭据）。检索时外部存储异常自动降级为其余召回。
- **自动建表 / 建集合**：保存配置与测试连接只做连通性探测，不创建任何表、集合或索引；首次上传文档时按驱动自动创建：data-store 执行 `CREATE TABLE IF NOT EXISTS dam_rag_chunks` 与索引（需要建表权限）；pgvector 执行 `CREATE EXTENSION IF NOT EXISTS vector` 并创建 `dam_rag_vectors` 表与索引（需要扩展权限）；Qdrant 在集合不存在时 `PUT` 创建集合（维度取当前 embedding 维度，距离 Cosine；已有集合适配同维度）；Milvus 自动创建集合（database 需已存在）；Weaviate 自动创建 `DamRagChunk` class；Pinecone 的索引需提前手动创建且维度一致；Neo4j 无需建表，写入时自动 `MERGE` 节点与关系，但不会自动创建唯一约束或索引（数据量大时可按需手动创建）。
- **测试连接**：data-store 执行 `SELECT 1`；pgvector 额外验证 `vector` 类型可用；Qdrant / Milvus / Weaviate / Pinecone 调用各自健康接口；Neo4j 执行 `RETURN 1`。

## 环境变量

见根目录 `.env.example` 的「知识库 RAG」段落：

- `EMBEDDING_API_KEY` / `EMBEDDING_BASE_URL` / `EMBEDDING_MODEL`：平台兜底 embedding（也兼容 `OPENAI_API_KEY`）。
- `OPENROUTER_API_KEY` / `OPENROUTER_RAG_MODEL`：平台兜底对话模型。
- `RAG_CONFIG_SECRET`：工作区配置加密密钥（建议 `openssl rand -base64 32`）；未配置时回退 `AUTH_SESSION_SECRET`。

## 代码落点

| 位置                                            | 职责                                                                                                                                                                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/knowledge/knowledge.ts` | 工作区、模型角色与视图、文档、引用、会话、SSE 事件、埋点分析等契约                                                                                                                                                |
| `packages/domain/src/knowledge/`                | 规范化块切分、RRF / 余弦 / 关键词打分、评测指标（纯函数）                                                                                                                                                         |
| `packages/knowledge/src/`                       | loaders、resources、chunking、providers（含流式 / rerank）、workspace-config、storage-urls、pg、data-store、vector-store、graph-store、storage-cleanup、store、retrieval、answer、会话、analytics、平台索引、上传 |
| `src/modules/knowledge/`                        | 权限校验与业务编排、Server Functions、`web/workbench/*` 全屏工作台组件                                                                                                                                            |
| `src/routes/tools/`                             | `/tools` 工具列表与 `/tools/rag` 工作台路由                                                                                                                                                                       |
| `src/routes/api/tools/rag/chat.ts`              | SSE 流式问答路由                                                                                                                                                                                                  |
| `scripts/reindex-knowledge.ts`                  | `pnpm rag:reindex` 平台知识库重建脚本                                                                                                                                                                             |

## 分期与后续

- 第一期：全屏工作台、工作区切换、SSE 多轮会话、全流程模型配置与测试、自定义存储保存 / 测试、资源能力拦截、动态评测分析。
- 第二期：评测黄金集、参数实验对比、`judge` 模型接入、调参建议。
- 第三期（当前）：自定义 data-store 实际读写、vector-store 多驱动（pgvector / Qdrant / Milvus / Weaviate / Pinecone）、Neo4j 图谱召回、DeepSeek 兼容与测试连接增强。
- 后续：rerank / 视觉 / 视频 / 音频真实解析处理管线、worker 异步索引、平台知识库同步到自定义存储。

## 验证

```bash
pnpm check
pnpm exec tsc --noEmit
pnpm test
pnpm rag:reindex
pnpm exec vite build
```
