# TanStack Router 踩坑复盘：中英文切换时页面自动回到顶部（STAR + SOP）

- Status: Recorded
- Date: 2026-12-20
- 相关文档：[i18n 指南](./i18n.md)、[i18n 无刷新切换复盘](./i18n-locale-switch-case-study.md)、[架构概览](../architecture/overview.md)
- 涉及代码：`src/router.tsx`、`src/components/LocaleSwitcher.tsx`、`src/lib/locale.ts`
- 依赖版本：`@tanstack/react-router@1.171.0`、`@tanstack/router-core@1.172.0`、`@tanstack/history@1.162.5`

> 一句话结论：TanStack Router 的滚动恢复默认按 history entry 的 `__TSR_key` 记录位置；中英文切换通过 `router.history.replace()` 静默替换 URL 时会生成新的 `__TSR_key`，导致“旧 key 的滚动快照”对不上“新 key 的目的地”，Router 走到“无缓存则回到顶部”的兜底逻辑。将 `getScrollRestorationKey` 改为稳定的 canonical `location.href` 后，逻辑上同一个页面的不同语言版本共用同一个滚动位置。

---

## 1. 背景（Situation）

DAM 的国际化使用 Paraglide 的 URL 策略：

- 中文（默认）：`/`、`/blog`、`/about`
- 英文：`/en/`、`/en/blog`、`/en/about`

TanStack Router 通过 rewrite 让内部路由表保持无前缀的 canonical 路径：

```ts
rewrite: {
  input: ({ url }) => deLocalizeUrl(url),
  output: ({ url }) => localizeUrl(url),
}
```

在之前的优化里，语言切换已经做到“不整页刷新、不重发 Server Functions、文案同步更新”：

```ts
const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
const nextHref = localizeHref(currentHref, { locale: nextLocale });
if (nextHref === currentHref) return;

router.history.replace(nextHref, router.history.location.state);
router.history.flush();
```

但随后出现了一个体验问题：

**在首页（或任意长页面）读到一半，点击右上角 `中 / EN` 切换语言，URL、文案和 `<html lang>` 都切换成功了，但页面会瞬间回到顶部。**

这里并没有整页 reload，也没有重新请求数据，滚动位置却在切换语言时被清空了。

---

## 2. 目标（Task）

语言切换需要同时满足：

1. **保持当前滚动位置**：窗口 `scrollY` 在切换前后一致；
2. 不整页刷新，不重建 QueryClient，不重发 Server Functions；
3. 不因 canonical 路由相同而重跑 loader；
4. 正常的路由跳转（如首页 → 博客）仍然按预期回到顶部；
5. 浏览器前进 / 后退仍然能恢复到对应历史记录的滚动位置；
6. query string 与 hash 保持，`<html lang>`、title、canonical、`og:locale` 同步更新；
7. 不使用 `setTimeout(() => window.scrollTo(...))` 这类脆弱兜底。

---

## 3. 核心原因（Root Cause）

### 3.1 TanStack Router 的滚动恢复是怎么工作的

开启：

```ts
scrollRestoration: true,
```

之后，Router 会接管滚动恢复（内部会把浏览器原生 `history.scrollRestoration` 设为 `manual`）：

1. 监听页面滚动，记录哪些滚动容器需要跟踪（窗口对应 `document`）；
2. 在 `onBeforeLoad` 时，把当前滚动位置快照保存到 `scrollRestorationCache[getKey(fromLocation)]`；
3. 在 `onRendered` 时，用 `getKey(toLocation)` 取出目标位置的快照并恢复；
4. 如果目标位置没有快照，且没有 hash，则执行兜底：`scrollTo({ top: 0, left: 0 })`。

缓存 key 由 `getScrollRestorationKey` 决定，**默认实现**是：

```ts
// @tanstack/router-core/src/scroll-restoration.ts
export const defaultGetScrollRestorationKey = (location: ParsedLocation) => {
  return location.state.__TSR_key! || location.href;
};
```

问题就出在这个默认的 `__TSR_key` 上。

### 3.2 `history.replace()` 每次都生成新的 `__TSR_key`

TanStack History 的 `replace` 实现（简化）：

```ts
replace: (path, state, navigateOpts) => {
  const currentIndex = location.state[stateIndexKey];
  state = assignKeyAndIndex(currentIndex, state);
  // ...
};

function assignKeyAndIndex(index, state) {
  const key = createRandomKey();
  return {
    ...state,
    key,
    __TSR_key: key,
    [stateIndexKey]: index,
  };
}
```

也就是说，每次 `router.history.replace(nextHref, ...)` 都会**生成一个新的随机 `__TSR_key`**，哪怕逻辑上是同一个页面。

中英文切换时发生的变化是：

| 维度                                   | 切换前 `/` | 切换后 `/en/`       | 是否变化 |
| -------------------------------------- | ---------- | ------------------- | -------- |
| 浏览器 public URL                      | `/`        | `/en/`              | 变化     |
| rewrite 后的 canonical `location.href` | `/`        | `/`                 | **不变** |
| history entry 的 `__TSR_key`           | `key-A`    | `key-B`（新随机值） | **变化** |
| `scrollRestoration` 默认 key           | `key-A`    | `key-B`             | **变化** |

### 3.3 为什么最终会“回到顶部”

在 `onRendered` 中，Router 会比较来源 key 和目标 key：

```ts
const cacheKey = getKey(event.toLocation);
const fromCacheKey = event.fromLocation && getKey(event.fromLocation);

if (shouldResetScroll && fromCacheKey && fromCacheKey !== cacheKey) {
  const fromElementEntries = scrollRestorationCache[fromCacheKey];
  if (fromElementEntries) {
    let toElementEntries = scrollRestorationCache[cacheKey];
    for (const elementSelector in fromElementEntries) {
      if (elementSelector === "window") {
        if (shouldResetScroll) {
          continue; // ← 关键：窗口滚动条目的快照不会复制到新 key
        }
      }
      toElementEntries[elementSelector] ??= fromElementEntries[elementSelector];
    }
  }
}

// 如果目标 key 没有窗口快照，且没有 hash：
if (!windowRestored) {
  scrollTo({ top: 0, left: 0 });
}
```

在这个场景中：

1. 旧 key `key-A` 下确实保存了 `scrollY = 650` 的快照；
2. 但 `history.replace` 把目标 key 变成了新的 `key-B`；
3. `shouldResetScroll` 为真时，**窗口滚动条目的快照会被有意跳过**（只拷贝嵌套滚动元素）；
4. 于是目标 key 没有窗口快照，`windowRestored` 为 `false`，Router 执行兜底 `scrollTo({ top: 0, left: 0 })`；
5. 用户看到的现象就是：语言切了，数据没重载，但页面回到顶部。

> 这不是 Paraglide 的问题，也不是 React 重新渲染导致的滚动重置，而是 **“逻辑页面身份”与“滚动恢复 key”不一致**：`__TSR_key` 是 history entry 的身份，而语言切换是一个逻辑页面的原地替换（replace）。

### 3.4 为什么默认 key 要设计成 `__TSR_key`

默认按 history entry 记录滚动位置，是为了服务浏览器历史语义：

- 普通 `PUSH` 导航产生新 entry，新页面从顶部开始是正确的；
- 浏览器后退 / 前进回到旧 entry 时，用旧 key 精确恢复当时的滚动位置；
- 同一路径打开多个历史记录时，彼此不应串位置。

但“原地替换语言前缀”不产生新的逻辑页面，这个语义与默认 key 冲突。

---

## 4. 如何定位问题（Diagnosis）

按“先证伪，再定位，最后验证”的顺序进行。

### 4.1 复现并排除整页刷新 / 数据重发

在长页面滚动到确定位置（例如 `window.scrollTo(0, 650)`），记录：

- `window.scrollY`
- `performance.getEntriesByType("navigation").length`
- 是否有新的 `_serverFn` 请求
- 页面上的临时 marker（如 `window.__damMarker`）

结果确认：

- 页面没有整页 reload；
- 没有新的 Server Functions 请求；
- 说明问题发生在客户端 Router 的滚动管理，而不是刷新或数据重载。

### 4.2 检查 Router 的滚动配置

在 `src/router.tsx` 中确认启用了：

```ts
scrollRestoration: true;
```

再去 `node_modules` 里读实际版本的实现，确认滚动恢复的默认 key 逻辑：

- `@tanstack/router-core/src/scroll-restoration.ts` 中的 `defaultGetScrollRestorationKey`
- `@tanstack/history/dist/esm/index.js` 中的 `replace` / `assignKeyAndIndex`
- `onBeforeLoad`、`onRendered` 的缓存写入 / 读取逻辑

关键确认点：**默认 key 优先取 `location.state.__TSR_key`，而 `history.replace()` 每次都会重新生成 `__TSR_key`。**

### 4.3 打印切换前后的 location 身份

可以在浏览器控制台或临时订阅 Router 事件观察：

```ts
router.subscribe("onBeforeLoad", (event) => {
  console.log("before", {
    href: event.fromLocation?.href,
    key: event.fromLocation?.state.__TSR_key,
    scrollY: window.scrollY,
  });
});

router.subscribe("onRendered", (event) => {
  console.log("rendered", {
    href: event.toLocation.href,
    key: event.toLocation.state.__TSR_key,
    scrollY: window.scrollY,
  });
});
```

典型输出会显示：

- `fromLocation.href` 与 `toLocation.href` 相同（rewrite 后都是 canonical `/`）；
- 两个 `__TSR_key` 不同；
- `onRendered` 之后 `scrollY` 变为 `0`。

这就把问题锁定在 **scroll restoration key 不稳定**，而不是文案、布局或 loader。

### 4.4 验证假设

将 `getScrollRestorationKey` 临时改为返回稳定的 canonical `location.href`，观察切换语言前后：

- `scrollY` 保持；
- URL 与文案正常切换；
- 无 reload、无重新请求。

修复后已验证：

| 步骤                 | URL    | `html lang` | `scrollY` |
| -------------------- | ------ | ----------- | --------- |
| 切换前（滚动到 650） | `/`    | `zh-CN`     | `650`     |
| 点击 EN              | `/en/` | `en`        | `650`     |
| 点击中文             | `/`    | `zh-CN`     | `650`     |

---

## 5. 解决方案（Action）

### 5.1 修改 `src/router.tsx`

```ts
const router = createTanStackRouter({
  routeTree,
  context,
  rewrite: {
    input: ({ url }) => deLocalizeUrl(url),
    output: ({ url }) => localizeUrl(url),
  },
  scrollRestoration: true,
  // 按 canonical 路由记录滚动位置（不使用每次 history.replace 都会变化的 __TSR_key），
  // 这样中英文切换仅改变本地化 URL 前缀，不会触发回到顶部
  getScrollRestorationKey: (location) => location.href,
  // ...
});
```

### 5.2 为什么是 `location.href`，而不是 `location.pathname`

这里传入的 `location` 是经过 `rewrite.input = deLocalizeUrl` 处理后的 **canonical location**：

- `/` 与 `/en/` → canonical `location.href` 都是 `/`（或相同路径串）；
- `/about?from=test` 与 `/en/about?from=test` → canonical `location.href` 都是 `/about?from=test`；
- 不同 query 仍会得到不同的 key，避免 `/blog?tag=a` 与 `/blog?tag=b` 串滚动位置；
- 如果在 key 里去掉了 locale，仍然保留了 search / hash，行为更接近“同一个逻辑页面”。

如果只用 `pathname`，不同 query 的页面会共用同一个滚动位置，容易串位；因此用包含 search 的 canonical `href` 更稳妥。

### 5.3 为什么不采用其他方案

| 方案                                                   | 问题                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| 切换后手动 `window.scrollTo(0, oldY)`                  | 需要自己处理布局、图片加载、嵌套滚动容器、前进后退，容易产生抖动和竞态        |
| `setTimeout(..., 0)` 等 Router 渲染后再滚动            | 时序脆弱，且会干扰其它导航的滚动恢复                                          |
| 关闭 `scrollRestoration`                               | 会丢失浏览器前进 / 后退时的滚动恢复能力                                       |
| 把语言切换改成 `push`                                  | 会在浏览器历史里留下重复页面，后退体验变差；当前用 `replace` 是对的           |
| 每次切换改成 `router.navigate({ resetScroll: false })` | 改动面更大，仍可能触发 loader / 路由匹配；当前已有稳定的 history.replace 链路 |

核心思路是：**让“同一逻辑页面的不同语言版本”拥有同一个滚动恢复 key，而不是在切换后手动补滚动。**

### 5.4 保留的既有配置

本次修复与之前 i18n 无刷新方案的配置相互配合：

- `rewrite.input = deLocalizeUrl`、`rewrite.output = localizeUrl`：路由表保持 canonical；
- `defaultStaleTime: Number.POSITIVE_INFINITY`：同 canonical 路径切语言不重跑 loader；
- `router.history.replace()` + `flush()`：不整页刷新，保留 QueryClient 与内存状态；
- `useLocale()` + `useM()`：让 React 与 React Compiler 感知 locale 变化。

---

## 6. 利用到的 TanStack Router 特性

| 特性 / API                                                                                                                    | 在 DAM 中的作用                                      | 关键点                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `scrollRestoration: true`                                                                                                     | 由 Router 统一管理滚动恢复，替代手写 `scrollTo`      | 会接管浏览器 `history.scrollRestoration`，按 key 缓存窗口与嵌套容器位置                          |
| `getScrollRestorationKey(location)`                                                                                           | 指定稳定的滚动恢复 key                               | 这是本次修复的核心；用 canonical `location.href` 替代易变的 `__TSR_key`                          |
| `rewrite.input` / `rewrite.output`                                                                                            | 让浏览器公开 URL 与内部 canonical 路由解耦           | 内部 `location.href` 不包含 `/en` 前缀，因此跨语言稳定；同时保留 Paraglide 的 URL 策略           |
| `router.history.replace()` / `flush()`                                                                                        | 客户端静默替换语言前缀 URL                           | 不 reload、不重发 Server Functions；注意 replace 会生成新 `__TSR_key`，因此需要自定义 scroll key |
| `useRouterState({ select })`                                                                                                  | `useLocale()` 订阅 `location.publicHref` 解析 locale | 通过 selector 精确订阅，避免无关状态导致重渲染                                                   |
| `defaultStaleTime`                                                                                                            | 防止同 canonical 路径被判定为 stale 后重跑 loader    | 与自定义路由级缓存、`invalidate` 配合                                                            |
| `defaultPreload: "intent"` / `defaultPreloadDelay` / `defaultPreloadStaleTime` / `defaultPreloadGcTime`                       | 悬停 / 触摸即预加载目标路由                          | 与滚动恢复无冲突；预加载不会改变当前历史记录                                                     |
| `defaultPendingComponent` / `defaultErrorComponent` / `defaultNotFoundComponent` / `defaultPendingMs` / `defaultPendingMinMs` | 全局骨架屏、错误边界与 404 体验                      | 滚动恢复在 `onRendered` 之后进行，骨架屏期间不会误判最终滚动位置                                 |
| `loader`、`notFound()`、`pageHead()`                                                                                          | 路由级数据加载、404 状态码、SEO / GEO                | 与 Server Functions、静态数据构建期内联配合                                                      |
| TanStack Query + `setupRouterSsrQueryIntegration`                                                                             | SSR Query 脱水 / 注水、客户端缓存                    | 语言切换不重建 QueryClient，数据不重发                                                           |

---

## 7. TanStack 其他特性未来怎么用

下面按“对 DAM 的价值 / 建议用法 / 注意事项”整理，作为后续演进候选。

### 7.1 `validateSearch` + `loaderDeps` + `useSearch`

**场景**：`/experience` 的类型筛选、`/blog` 的标签 / 搜索、MCP Market 的工具关键字。

**建议用法**：

```ts
const searchSchema = z.object({
  type: z.enum(["full-time", "internship", "part-time", "contract"]).optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/experience/")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ type: search.type, q: search.q }),
  loader: ({ deps }) => listExperience({ data: deps }),
});
```

**收益**：

- 筛选条件进入 URL，可分享、可刷新、可前进后退；
- `loaderDeps` 变化才触发 loader，避免无关状态重载；
- 配合 `getScrollRestorationKey: (location) => location.href`，不同筛选条件自动拥有独立滚动位置；
- 与 i18n rewrite 兼容：canonical 路径 + search 决定 key。

**注意**：schema 中给默认值，避免重复校验；loader 内对空结果和失败做降级。

### 7.2 `useElementScrollRestoration` + `data-scroll-restoration-id`

**场景**：

- 博客代码块 / 长表格的横向滚动；
- 作品集文件树、仓库代码浏览器列表；
- MCP Playground 的日志 / 结果面板；
- 未来可能出现的长列表独立滚动区域。

**建议用法**：

- 给滚动容器加 `data-scroll-restoration-id="mcp-log"`；
- 在组件里使用 `useElementScrollRestoration({ id: "mcp-log" })` 或 `getElement`；
- 自定义 `getKey` 时与 Router 的 `getScrollRestorationKey` 保持同一套逻辑页面身份。

**注意**：

- 窗口滚动恢复和元素滚动恢复是两套入口，元素需要在渲染后存在（有稳定 id 或选择器）；
- 不要给同一个滚动容器同时维护手写 `scrollTop` 状态和 Router 恢复；
- 列表 virtualization 场景需要确认元素在恢复时已经渲染出足够高度。

### 7.3 `Link` / `navigate` 的 `resetScroll` 与 hash 滚动

**场景**：

- 博客目录 / 文档锚点跳转；
- 同一页面内切换 tab 或筛选时不想改变滚动位置；
- MCP 文档里从目录跳到某个工具章节。

**建议用法**：

- 普通页面跳转保持默认 `resetScroll: true`；
- 明确需要保持当前位置的交互使用 `resetScroll: false`；
- 按需控制 `hashScrollIntoView` 与 `defaultHashScrollIntoView`；
- 语言切换仍推荐走 `history.replace` + 稳定 scroll key，不用 `navigate` 反复模拟。

### 7.4 `beforeLoad` + `redirect`

**场景**：

- 旧路径重定向（如旧作品集路径到 `/projects/...`）；
- 未来需要登录的 MCP 配置页或管理页；
- 无效筛选参数规范化。

**建议用法**：

```ts
beforeLoad: ({ location }) => {
  if (needRedirect(location)) {
    throw redirect({ to: "/projects/github", replace: true });
  }
};
```

**注意**：重定向默认会重新执行滚动策略；如果重定向目标是同一逻辑页面，确认 key 规则和 `resetScroll` 行为一致。

### 7.5 `loader` + TanStack Query 的缓存协作

**场景**：博客列表、文章详情、GitHub 仓库数据、MCP 工具目录。

**建议用法**：

- 路由 `loader` 调用 Server Functions；客户端缓存交给 QueryClient；
- 使用 `queryOptions` 统一 query key 与请求函数；
- 慢页面保留 `pendingComponent`，失败保留错误边界；
- 手动刷新用 `router.invalidate()` / `queryClient.invalidateQueries()`；
- 不要把 `defaultStaleTime: Infinity` 理解为永不刷新，需要刷新时应显式失效。

### 7.6 `useRouterState` / `useMatch` 做全局体验增强

**场景**：

- 顶部导航的 pending 进度条 / 全局加载状态；
- 回到顶部按钮根据当前路径或滚动状态显隐；
- 当前路由的 active 状态与面包屑。

**建议用法**：用 `useRouterState({ select: (s) => ... })` 精确选择需要的字段，避免整棵 router state 变化都触发组件重渲染。

### 7.7 其它可按需评估的能力

| 特性                                         | 潜在场景                                       | 建议                                                                       |
| -------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| `viewTransition`                             | 页面切换过渡动画                               | 作为渐进增强，尊重 `prefers-reduced-motion`，与现有装饰动效统一节奏        |
| `remountDeps`                                | 某些详情页在参数变化时需要强制重置局部组件状态 | 谨慎使用，优先通过 key / props 管理；注意不要影响滚动恢复                  |
| Route masking                                | 长 URL 展示为更友好的公开路径                  | 只有在确有需求时引入，并确保 masked / canonical 身份与 scroll key 规则一致 |
| `defaultStructuralSharing`                   | 减少大对象引用变化导致的无效渲染               | 结合 React Compiler 与 Query 的结构共享评估                                |
| TanStack Start Server Functions + middleware | 新 API、鉴权、缓存、限流                       | 继续遵守“所有第三方 API 经服务端代理、密钥仅服务端”的硬约束                |

---

## 8. 可复用 SOP

### SOP A：为含 URL rewrite / 语言前缀的项目配置滚动恢复

1. **明确逻辑页面身份**
   - 一个逻辑页面由哪些维度决定：canonical path？search？是否忽略 locale 前缀？
   - 如果是多语言 + URL rewrite，逻辑页面身份应是 canonical URL，而不是浏览器的 public URL，也不是单次 history key。
2. **开启 `scrollRestoration: true`**
   - 不要关闭；保留前进 / 后退的滚动恢复能力。
3. **显式提供 `getScrollRestorationKey`**
   - 存在 URL rewrite、语言前缀、history.replace 原地切换时，必须检查默认 `__TSR_key` 是否稳定；
   - 推荐返回 canonical `location.href`（包含 search / hash）；若产品要求忽略 hash 或 search，再按实际语义裁剪。
4. **确保 Locale 切换不触发 loader 重跑**
   - 配合 `defaultStaleTime` 或路由级 `staleTime`，并保留显式 `invalidate` 刷新入口。
5. **验证五条路径**
   - 普通 PUSH 导航：应到顶部；
   - 浏览器后退 / 前进：应恢复对应历史记录滚动位置；
   - 语言切换（replace）：应保持当前位置；
   - 带 query / hash 的页面切换语言：query / hash 保留，位置保持；
   - 嵌套滚动容器（如有）：独立恢复正确。

### SOP B：10 分钟定位“切语言回到顶部”

1. **复现**：滚动到 `scrollY = 650`，点击语言切换。
2. **排除 reload**：检查 `performance.getEntriesByType("navigation").length`、临时 marker、Network 是否有 `_serverFn` 请求。
3. **打印身份**：
   - `window.location.href`（浏览器 public URL）
   - `router.latestLocation.href`（rewrite 后的 canonical href）
   - `history.state.__TSR_key` / `router.latestLocation.state.__TSR_key`
   - 对比切换前后。
4. **对比 Router 事件**：订阅 `onBeforeLoad` / `onRendered`，观察 `fromLocation` / `toLocation` 的 `href` 与 `__TSR_key`。
5. **判定根因**：
   - canonical href 相同但 key 不同 → 默认 scroll key 不稳定，改用 `getScrollRestorationKey`；
   - key 相同但位置仍丢失 → 检查是否整页 reload、是否组件 remount 触发内容高度变化、是否有自定义 `scrollTo(0,0)`；
   - 嵌套容器丢失 → 检查 `useElementScrollRestoration` / `data-scroll-restoration-id`。
6. **修复后回归**：普通导航、后退前进、语言切换、带 query / hash 页面。

### SOP C：验证命令与手动检查

```bash
pnpm exec biome check
pnpm exec tsc --noEmit
pnpm build
pnpm preview --port 4173
```

手动检查：

1. 打开首页，向下滚动到任意非零位置（记录 `window.scrollY`）；
2. 点击右上角 `中 / EN`，确认 URL、`<html lang>`、标题、文案切换，`scrollY` 保持不变；
3. 再切回中文，`scrollY` 仍保持不变；
4. 点击导航到其它页面：应正常回到顶部；浏览器后退：应回到之前位置；
5. 在带 query 的页面（如 `/about?from=test`）重复上述切换；
6. 控制台确认没有整页 reload（navigation entries 仍为 1）。

---

## 9. 常见误区（Anti-patterns）

- ❌ 用 `setTimeout(() => window.scrollTo(0, oldY), 0)` 补救：与 Router 的 `onRendered` 恢复顺序竞态，图片 / 字体加载后位置还会漂移。
- ❌ 因为切语言回顶部就关闭 `scrollRestoration`：会破坏前进后退恢复。
- ❌ 用 `location.pathname` 做 key 却忽略 search：带筛选条件的页面会共用滚动位置。
- ❌ 把 `__TSR_key` 持久化到业务状态或作为业务缓存 key：它是单次 history entry 身份，会因 replace 变。
- ❌ 把语言切换改成 `push`：会多出历史记录，后退会退回上一个语言版本。
- ❌ 在滚动恢复之外再叠加一套手写 `sessionStorage` 滚动缓存：两套系统互相覆盖，难以排查。

---

## 10. 结论

本次问题的本质不是“语言切换导致页面重载”，而是：

> **TanStack Router 默认用 history entry 的 `__TSR_key` 关联滚动快照；`router.history.replace()` 原地切换语言前缀时一定会生成新的 `__TSR_key`，于是旧快照对不上新 key，Router 走 `scrollTo(0, 0)` 兜底。**

修复方式是把滚动恢复身份从易变的 history entry key 提升为稳定的逻辑页面身份（canonical `location.href`）：

```ts
scrollRestoration: true,
getScrollRestorationKey: (location) => location.href,
```

这也给项目留下了一条长期约定：**凡是使用 URL rewrite / 多语言前缀 / 原地 replace 的站点，都应显式定义 `getScrollRestorationKey`，用 canonical URL 作为滚动恢复 key。**
