# 知识库 RAG 工作台（工具集）

站点在 Header 的「工具集」下提供 `/tools/rag` 全屏工作台：登录用户可以在工作区（workspace）内配置 RAG 全流程模型与自定义存储、上传文档构建离线知识库、进行 SSE 流式多轮对话，并通过埋点沉淀动态查看评测分析。

## 架构

```text
工具集 /tools → /tools/rag（全屏工作台，隐藏全站 Header / Footer）
  ├─ RAG Chat：SSE 流式多轮会话 + 引用来源 + 检索范围
  ├─ 离线构建：工作区文档上传 / 删除 + 平台知识库索引状态与重建
  ├─ 配置：chat / embedding（必选）与 rerank / judge / queryRewrite / vision / video / audio（可选）+ data-store / vector-store
  └─ 评测调参：基于 knowledge_query_logs 动态聚合指标与趋势

文档来源
  ├─ 平台知识库：Post / Project / Experience / SiteProfile / PhotoSet（所有工作区默认引用）
  └─ 工作区知识库：用户上传的 Markdown / TXT / HTML / PDF / DOCX
        │
        ▼
资源画像（resources.ts）：图片 / 扫描 PDF / 视频 / 音频 → 校验对应模型能力，缺少则拦截上传
        │
        ▼
loaders.server.ts 解析块 → chunking.ts 切分 → workspace embedding 模型向量化 → knowledge_chunks
        │
问题 → 查询改写（可选）→ 向量 + 关键词召回 → RRF 融合 → rerank（可选）→ topK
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
- 接口地址统一为 OpenAI 兼容风格：`{baseUrl}/chat/completions`、`{baseUrl}/embeddings`、`{baseUrl}/rerank`。

## 上传与资源拦截

- 入口：离线构建面板，支持 md / markdown / txt / html / htm / pdf / docx，单文件上限 3MB（受 Vercel 请求体限制，超限需后续接对象存储直传）。
- 上传前先做资源画像：文档含图片或扫描版 PDF 需要 `vision`，含视频需要 `video`，含音频需要 `audio`。未配置对应模型时直接拦截并返回缺失角色提示；缺少 `embedding` 模型也无法上传建索引。
- 直接上传 mp4 / mp3 等音视频文件目前一律不支持（解析器仅支持上述文档类型），会给出明确提示。
- 上传在请求内同步解析、切分、向量化并写入工作区知识库；失败返回明确错误（为空、类型不支持、超过大小限制、无法提取文本、资源模型缺失等）。
- 平台索引：`pnpm rag:reindex`（完整重建）或主所有者在面板点击「重建平台索引」。内容 hash 与 embedding 模型都未变化会跳过；生产环境建议用脚本或后续交由 worker 异步执行。

## 检索、流式问答与多轮会话

- 召回：向量余弦相似度 + 关键词打分（中文二元组 + 英文单词，标题 / 标题路径 / 正文加权）各取前 60，经 RRF（k=60）融合；配置 `rerank` 时取更多候选并重排，失败自动保留 RRF 结果；配置 `queryRewrite` 时先改写检索查询。关键词过滤与打分在数据库侧完成，正文只对最终入选 chunk 按 id 回取，避免远程 Postgres 下全量正文传输导致的首包延迟。
- SSE：`POST /api/tools/rag/chat` 返回 `text/event-stream`，事件依次为 `meta`（会话 ID、检索模式）、`citations`、`delta`（流式增量的回答内容）、`done`（最终回答、引用、耗时、是否模型回答）与 `error`。客户端断开时中止上游生成。
- 会话：`rag_conversations` / `rag_messages` 保存多轮历史，回答时带上最近若干轮消息作为上下文；支持切换历史会话、新建与删除。
- 降级：对话模型未配置或流式失败时 `chatUsed=false`，直接把最相关片段拼接为回答并返回 `delta`；embedding 失败时降级为纯关键词检索。
- `knowledge_query_logs` 记录每次提问（工作区、用户、问题、范围、回答、引用数、检索模式、是否模型回答、耗时），用于评测面板与调参。

## 评测调参（动态分析）

评测面板分为两个页签：

- **使用分析**：实时聚合 `knowledge_query_logs`，展示总提问数、模型回答率、无引用回答数、检索模式分布、平均 / P95 延迟、平均引用数、近 14 天提问趋势、高频问题与最近提问列表，并给出调参提示。
- **黄金集评测**：在工作区内维护标注用例（问题 + 期望关键词 + 可选参考答案，最多 50 条），选择 `topK`（1–12）、检索范围、是否启用重排模型与查询改写模型，批量运行最多 10 条用例的完整 RAG 问答（不写入使用埋点日志）。每轮实验保存参数、逐题结果与聚合指标（关键词命中率、判定模型平均分、引用覆盖率、模型回答率、平均延迟、失败数），可在历史实验中切换对比。配置 `judge` 模型时自动为每题打分（0–10 分 + 理由）；未配置时仅统计关键词命中率与引用覆盖率。

## 自定义存储

配置页支持提供自定义 `data-store`（Postgres）与 `vector-store`（Postgres + pgvector 或 HTTP 地址），保存前校验证书与公网主机可达，测试连接支持 PostgreSQL `SELECT 1` 或 HTTP 可达性探测。当前版本第三方存储为保存与测试阶段，索引与检索实际仍读写平台内置 Postgres；后续批次切换实际读写与 pgvector 索引。

## 环境变量

见根目录 `.env.example` 的「知识库 RAG」段落：

- `EMBEDDING_API_KEY` / `EMBEDDING_BASE_URL` / `EMBEDDING_MODEL`：平台兜底 embedding（也兼容 `OPENAI_API_KEY`）。
- `OPENROUTER_API_KEY` / `OPENROUTER_RAG_MODEL`：平台兜底对话模型。
- `RAG_CONFIG_SECRET`：工作区配置加密密钥（建议 `openssl rand -base64 32`）；未配置时回退 `AUTH_SESSION_SECRET`。

## 代码落点

| 位置                                            | 职责                                                                                                                                    |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/knowledge/knowledge.ts` | 工作区、模型角色与视图、文档、引用、会话、SSE 事件、埋点分析等契约                                                                      |
| `packages/domain/src/knowledge/`                | 规范化块切分、RRF / 余弦 / 关键词打分、评测指标（纯函数）                                                                               |
| `packages/knowledge/src/`                       | loaders、resources、chunking、providers（含流式 / rerank）、workspace-config、store、retrieval、answer、会话、analytics、平台索引、上传 |
| `src/modules/knowledge/`                        | 权限校验与业务编排、Server Functions、`web/workbench/*` 全屏工作台组件                                                                  |
| `src/routes/tools/`                             | `/tools` 工具列表与 `/tools/rag` 工作台路由                                                                                             |
| `src/routes/api/tools/rag/chat.ts`              | SSE 流式问答路由                                                                                                                        |
| `scripts/reindex-knowledge.ts`                  | `pnpm rag:reindex` 平台知识库重建脚本                                                                                                   |

## 分期与后续

- 第一期（当前）：全屏工作台、工作区切换、SSE 多轮会话、全流程模型配置与测试、自定义存储保存 / 测试、资源能力拦截、动态评测分析。
- 第二期：评测黄金集、参数实验对比、`judge` 模型接入、调参建议。
- 第三期：自定义 Postgres + pgvector data-store / vector-store 实际读写切换、rerank / 视觉理解真实处理管线、worker 异步索引。

## 验证

```bash
pnpm check
pnpm exec tsc --noEmit
pnpm test
pnpm rag:reindex
pnpm exec vite build
```
