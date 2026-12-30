# Workspace 包与分层约定

DAM 使用 pnpm workspace 组织代码：`src/` 保留 TanStack Start 应用层（路由、Server Functions、各业务域的 application / infrastructure / web / server 入口），可复用的契约、纯领域规则、服务端运行时与常驻服务拆分到 `packages/`。这样既保持应用开发体验，也为后续把单个后端能力迁移到其他语言留出协议边界。

## 包清单

| 包                   | 路径                     | 职责                                                                    | 依赖                                                                                                       | README                                           |
| -------------------- | ------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `@dam/contracts`     | `packages/contracts`     | 纯类型、zod schema、共享常量、协议元数据                                | `@dam/domain`、`zod`                                                                                       | [README](../../packages/contracts/README.md)     |
| `@dam/domain`        | `packages/domain`        | 纯领域规则、类型、ImageKit 路径约定                                     | 无外部依赖                                                                                                 | [README](../../packages/domain/README.md)        |
| `@dam/server-kit`    | `packages/server-kit`    | PostgreSQL / Prisma、MongoDB、Redis、HTTP、MCP、Outbox、Mail、SSRF 防护 | `@dam/contracts`、第三方运行时                                                                             | [README](../../packages/server-kit/README.md)    |
| `@dam/media`         | `packages/media`         | ImageKit 适配、封面生成、媒体上传用例                                   | `@dam/contracts`、`@dam/domain`、`@dam/server-kit`、sharp、ImageKit SDK                                    | [README](../../packages/media/README.md)         |
| `@dam/notifications` | `packages/notifications` | 通知邮件 Outbox 消费与模板变量                                          | `@dam/contracts`、`@dam/server-kit`、`zod`                                                                 | [README](../../packages/notifications/README.md) |
| `@dam/knowledge`     | `packages/knowledge`     | 文档解析、切分索引、混合检索与 RAG 回答                                 | `@dam/contracts`、`@dam/domain`、`@dam/media`、`@dam/server-kit`、unpdf / mammoth / linkedom / readability | [README](../../packages/knowledge/README.md)     |
| `@dam/collab`        | `packages/collab`        | Hocuspocus 常驻服务入口、协作令牌与文档服务                             | `@dam/contracts`、`@dam/server-kit`、`@hocuspocus/server`、`yjs`                                           | [README](../../packages/collab/README.md)        |
| `@dam/worker`        | `packages/worker`        | Outbox 轮询常驻 worker 入口                                             | `@dam/notifications`、`@dam/server-kit`                                                                    | [README](../../packages/worker/README.md)        |

## 依赖方向

```text
@dam/domain            （无外部依赖）
    ▲
    │ 类型 / 纯规则
@dam/contracts  ──▶  @dam/domain
    ▲
    │
@dam/server-kit  ──▶  @dam/contracts
    ▲
    ├── @dam/media          （+ @dam/domain、sharp、ImageKit SDK）
    ├── @dam/knowledge      （+ @dam/domain、@dam/media、unpdf、mammoth、linkedom、readability）
    ├── @dam/notifications  （+ zod）
    ├── @dam/worker         （+ @dam/notifications）
    └── @dam/collab         （+ @hocuspocus/server、yjs）

src/（TanStack Start 应用）──▶ 所有 @dam/* 包的公开入口
```

- 包之间只允许按上图方向依赖；`@dam/contracts` 与 `@dam/domain` 不允许相互反向依赖，也不允许引用应用层。
- 包内不得使用应用路径别名 `#/`、`@/`，相对引用不得越出各自包目录。
- 应用层与测试不得绕过包入口直接引用 `packages/*/src`，应使用 `@dam/<pkg>/<子路径>`。
- 以上规则由 `scripts/check-architecture.mjs` 执行，并已接入 `pnpm check`（也可单独执行 `pnpm check:arch`）。

## 源码直出与构建

除两个常驻服务外，包均采用源码直出：`package.json` 中 `"exports": { "./*": "./src/*.ts" }`，无需预先构建。Vite、Rstest、tsx 与 TypeScript 会直接解析到 `src/` 下的 TypeScript 源码。

```ts
// 应用层示例
import { assertOwnerActor } from "@dam/contracts/auth/actor";
import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { uploadMediaForActor } from "@dam/media/media.service.server";
import { processNotificationEmailOutbox } from "@dam/notifications/outbox.server";
```

`@dam/worker` 与 `@dam/collab` 通过 tsdown 打包为独立的 `dist/index.mjs`：

```bash
pnpm build:services   # 同时构建 worker 与 collab
pnpm --filter @dam/worker build
pnpm --filter @dam/collab build
```

两个服务的 `tsdown.config.ts` 使用 `deps.alwaysBundle: [/^@dam\//]` 将 `@dam/*` 源码打入产物，不再 alias 根目录的 `src/`，因此可以脱离应用源码独立构建与部署（见 `docs/guides/railway-services.md`）。

## 数据与生成物

- Prisma Client 生成目录为 `packages/server-kit/src/generated/prisma`（已在 `.gitignore` 与 `cspell.json` 中忽略），由 `pnpm install` 的 postinstall 或 `pnpm exec prisma generate` 生成，不要手改。
- `prisma/schema.prisma` 仍是单库单 schema，但表归属按业务域划分；schema 变更后执行 `pnpm db:push`。
- `src/` 下不再有 `src/server/`、`src/modules/*/contracts/`、`src/modules/*/domain/`；编辑器 Tiptap 扩展（依赖 UI 框架）保留在 `src/modules/blog/editor-extensions.ts`。

## 跨语言迁移路径

1. **先冻结协议**：`@dam/contracts` 与 REST OpenAPI（`@dam/server-kit/http/openapi.server.ts` 生成）是跨语言边界；契约变更即协议变更。
2. **低耦合服务优先**：`@dam/notifications` + `@dam/worker`、`@dam/collab`、`@dam/media` 依赖面小，最容易换成 Go / Rust / Python 实现或独立服务；其他语言实现只需遵守 contracts / OpenAPI / 数据库表约定。
3. **业务编排留在应用**：博客、作品集、MCP 等重耦合模块的 application / web 仍留在 `src/modules/`，待依赖进一步收敛后再评估拆分。
4. **迁移时同步更新文档**：新语言服务如替换某个 `@dam/*` 包，需要在根 `README.md` 的目录结构、本文件包清单及对应包 README 中标注替代关系。

## 新增包 / 文件的检查清单

1. 在 `packages/<pkg>/src/` 放置源码，创建 `package.json`（`"type": "module"`、`"exports": { "./*": "./src/*.ts" }`）与继承根配置的 `tsconfig.json`。
2. 在根 `package.json` 的 `dependencies` 中加入 `"@dam/<pkg>": "workspace:*"`，执行 `pnpm install --offline` 链接 workspace。
3. 补写 `packages/<pkg>/README.md`，并在本文包清单与根 `README.md` 目录结构同步登记。
4. 确认依赖方向符合上图，运行 `pnpm check`、`pnpm exec tsc --noEmit`、`pnpm test`；涉及常驻服务时再跑 `pnpm build:services`。
