# @dam/knowledge

DAM 工具集（`/tools/rag`）的知识库 RAG 服务端能力：文档解析、资源画像与能力校验、切分索引、混合检索、流式回答、工作区配置、多轮会话与使用分析。

## 目录结构

```text
src/
  loaders.server.ts          # Markdown / TXT / HTML / PDF / DOCX 解析为规范化块
  resources.ts               # 资源画像（图片 / 视频 / 音频 / 扫描 PDF）与所需模型角色
  chunking.ts                # 调领域包切分并生成 contentHash / embedding 文本
  providers.server.ts        # OpenAI 兼容 embedding / chat（含流式 / rerank），支持自定义配置
  workspace-config.server.ts # 工作区模型 / 存储配置加密、脱敏视图、合并校验与连通测试
  store.server.ts            # 工作区 / 知识库 / 文档 / chunk / 提问日志的 Prisma 读写
  retrieval.server.ts        # 向量 + 关键词召回，RRF 融合与可选重排
  answer.server.ts           # 查询改写、重排、多轮上下文、流式回答与 SSE 事件
  conversations.server.ts    # 会话与多轮消息持久化
  analytics.server.ts        # 埋点日志聚合为工作台评测指标
  platform-index.server.ts   # 重建平台知识库（只收录已发布公开内容）
  personal-ingest.server.ts  # 工作区上传文档解析、资源拦截并写入索引
  views.server.ts            # 数据库行到跨端契约视图的映射
```

## 依赖边界

- 依赖 `@dam/contracts`（知识库契约）、`@dam/domain`（分块 / 排序 / 评测指标）、`@dam/server-kit`（Prisma / Mongo / 远程网络安全）、`@dam/media`（ImageKit Markdown 回退读取）。
- 解析库：`unified` / `remark-parse` / `remark-gfm`（Markdown）、`unpdf`（PDF）、`mammoth`（DOCX）、`linkedom` + `@mozilla/readability`（HTML）；存储连接测试使用 `pg`。
- 不依赖 React、TanStack Start 或应用层源码，后续可以独立迁移为常驻服务或 worker 任务。

## 使用方式

```ts
import { answerKnowledgeQuestionStream } from "@dam/knowledge/answer.server";
import { reindexPlatformKnowledge } from "@dam/knowledge/platform-index.server";
```

- 重建平台索引：`pnpm rag:reindex`（或站点主所有者在 `/tools/rag` 工作台点击重建）。内容 hash 与 embedding 模型都未变化时自动跳过；下线 / 删除的内容会在同步末尾移除。
- 工作区上传：应用层校验工作区归属后调用 `ingestUploadedKnowledgeDocument`，传入工作区配置；上传前先做资源画像，缺少 `vision` / `video` / `audio` 能力或 `embedding` 未配置时直接拦截。
- 配置解析：`mergeWorkspaceConfig` 校验 URL 与公网可达、加密 API Key / 存储连接串、要求必要模型 `chat` + `embedding` 就绪；视图只返回脱敏提示；`testModelConfig` / `testStorageConnection` 提供连通性测试。
- 检索降级：未配置或调用失败时保留关键词检索与片段拼接回答；rerank 失败保留 RRF 排序。

## 环境变量

| 变量                   | 说明                                                                |
| ---------------------- | ------------------------------------------------------------------- |
| `EMBEDDING_API_KEY`    | 平台兜底 OpenAI 兼容 embedding 密钥（也兼容 `OPENAI_API_KEY`）      |
| `EMBEDDING_BASE_URL`   | 默认 `https://api.openai.com/v1`                                    |
| `EMBEDDING_MODEL`      | 默认 `text-embedding-3-small`                                       |
| `OPENROUTER_API_KEY`   | 平台兜底对话模型密钥（复用封面提示词同一 key）                      |
| `OPENROUTER_RAG_MODEL` | 可选，覆盖平台兜底 RAG 对话模型                                     |
| `RAG_CONFIG_SECRET`    | 工作区配置 AES-256-GCM 加密密钥；未配置时回退 `AUTH_SESSION_SECRET` |

## 当前边界

- 向量存储使用 Postgres `Float[]` 并在应用内计算余弦相似度；自定义 data-store / vector-store 当前为保存 + 连通测试，实际读写切换与 pgvector 在第三期。
- 图片 / 扫描 PDF / 视频 / 音频目前做资源能力拦截与配置校验，真实多模态解析与 OCR 管线待后续接入。
- 评测目前是基于 `knowledge_query_logs` 的动态聚合；黄金集与参数实验、`judge` 模型接入在第二期。
- 视觉 / 视频 / 音频模型配置与测试可用，但上传解析仍只支持 md / txt / html / pdf / docx（音视频文件直接拦截）。

## 验证

```bash
pnpm check
pnpm exec tsc --noEmit
pnpm test
pnpm rag:reindex
```
