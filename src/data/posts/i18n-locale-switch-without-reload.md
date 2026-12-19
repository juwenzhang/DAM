---
slug: i18n-locale-switch-without-reload
title: TanStack Start + Paraglide 踩坑：语言切换不重发请求且文案同步更新
description: 在 TanStack Start 中接入 Paraglide 后，点击语言切换曾导致整页刷新、Server Functions 重发，之后又出现地址切换但 React 文案不更新。根因分别是 Paraglide URL 策略触发了 location 跳转、TanStack Router 将同 canonical 路径判为 stale，以及 React Compiler 缓存了隐式读取全局 locale 的消息函数。本文用 STAR 法则记录问题、修复方案与实测结果。
date: 2026-12-20
tags: [i18n, paraglide, tanstack-start, react-compiler]
coverImage: /blog-covers/i18n-locale-switch-without-reload.webp
---

# TanStack Start + Paraglide 踩坑：语言切换不重发请求且文案同步更新

这篇文章记录我在 DAM 项目中接入 Paraglide 国际化时遇到的一个组合问题：切换语言会整页刷新并重发数据请求；改成无刷新后，地址栏变了但部分文案不更新。下面按 STAR 法则整理背景、目标、排查修复过程与最终结果。

## 背景（Situation）

DAM 基于 TanStack Start + TanStack Router，语言方案使用 Paraglide JS 的 URL 策略：

- `zh-CN` 为默认语言，不带前缀；
- `en` 使用 `/en/...` 前缀；
- Router 通过 `rewrite.input = deLocalizeUrl`、`rewrite.output = localizeUrl` 保持内部路由表为无前缀 canonical 路径。

最初语言切换按钮直接调用 Paraglide 的 `setLocale()`。点击后页面发生整页刷新：

- TanStack Query 的 QueryClient 被重建；
- 当前页相关的 Server Functions（`_serverFn`）全部重新发起请求；
- 依赖 GitHub API 的作品集页面会重新进入骨架屏，网络慢时看起来像卡住。

改成客户端替换 URL 后，又出现第二个问题：URL、`<html lang>`、title 都切换了，但首页 Hero、Footer 等中文案仍停留在旧语言。

## 目标（Task）

语言切换需要同时满足：

1. 不整页刷新；
2. 不重建 QueryClient、不重发 Server Functions；
3. 不因 canonical 路径相同而让 Router 重跑 loader；
4. 当前页面所有 `m.*()` 文案随 locale 同步更新；
5. 保留 query string 与 hash；
6. `<html lang>`、title、canonical、`og:locale` 一起更新。

## 排查与修复（Action）

### 1. 把整页跳转换成客户端历史替换

Paraglide 的 URL 策略下，`setLocale()` 内部会通过 `window.location` 跳转到新地址，这等于重新加载整个应用。

改为在 `LocaleSwitcher` 中计算目标地址，再交给 TanStack Router 的历史对象：

```ts
const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
const nextHref = localizeHref(currentHref, { locale: nextLocale });

if (nextHref === currentHref) return;

router.history.replace(nextHref, router.history.location.state);
router.history.flush();
```

`router.history.flush()` 用来让排入 microtask 的 `replaceState` 立即生效，避免状态更新延迟一拍。

### 2. 阻止同 canonical 路径的 loader 重跑

切换语言后，经过 rewrite 得到的 canonical 路径没有变化（例如 `/` 切换到 `/en/` 后内部仍然是 `/`）。TanStack Router 会把这种 `sameHref` 情况视为 stale reload，在 `staleTime` 为 0 时重新执行 loader。

在 `src/router.tsx` 中设置：

```ts
defaultStaleTime: Number.POSITIVE_INFINITY
```

这样数据默认保持新鲜；需要刷新时通过 `invalidate` 显式触发。对内容型站点来说，路由级数据在会话内保持稳定更符合预期。

### 3. 让 React 和 React Compiler 感知 locale 变化

这一步是最隐蔽的。

Paraglide 生成的 `m.*()` 会隐式读取全局 locale，调用时并不通过参数传入。React Compiler 无法知道这个隐式依赖，会把组件 JSX 与 `useMemo` 中的文案结果当成常量缓存。

第一版尝试增加 `useM()`，但 `useMemo(() => ({ ...m }), [locale])` 仍被编译器提升为 sentinel 常量，`useM()` 每次都返回同一个对象引用，文案依然不更新。

最终在 `src/lib/locale.ts` 中采用下面的写法：

```ts
export function useLocale() {
  return useRouterState({
    select: (state) =>
      extractLocaleFromUrl(state.location.publicHref) ?? getLocale(),
  });
}

export function useM(): Messages {
  "use no memo";
  const locale = useLocale();
  const localized = useMemo(
    () => ({ locale, messages: { ...messagesModule.m } }),
    [locale],
  );
  return localized.messages;
}
```

关键点：

- `useLocale()` 从 Router state 的 `publicHref` 解析 locale，URL 变化时触发订阅更新；
- `"use no memo"` 关闭该 Hook 上的 React Compiler 优化；
- 返回对象在 callback 中显式引用 `locale`，避免 Biome 认为依赖多余，同时保证 locale 变化时生成新的消息对象引用；
- 组件统一使用 `const m = useM()`；路由 `head()` 等非渲染上下文继续使用静态 `m` 和 `getLocale()`；
- 所有依赖 locale 的派生数据（日期、状态标签、项目描述、工具列表）都显式接收 `locale` 或 `m`。

### 4. 数据层与 SEO 同步迁移

仅仅让界面文案更新还不够。项目中的展示数据也需要多语言回退字段：

- 经历：`ExperienceEntry` 增加 `*En` 字段，通过 `localizeExperienceEntry()` 回退；
- 项目：`ProjectSeed` / `ProjectRepo` 增加 `descriptionEn`、`techStackEn`；
- 博客索引：`PostMeta` 增加 `titleEn`、`descriptionEn`；
- SEO：`pageHead()` 的默认 `og:image:alt`、JSON-LD 的 `inLanguage` 与描述随 locale 输出对应语言。

## 结果（Result）

修复后在 production preview 中用无头 Chrome 实测：

- 在 `/` 与 `/en/` 之间切换，以及访问 `/about?from=test` 等带 query 的页面，path、query、`lang`、title、canonical、`og:locale`、h1、导航与 Footer 全部同步；
- 页面标记 `window.__damMarker` 保持存活，`performance.getEntriesByType("navigation").length` 为 1，说明没有整页 reload；
- 点击切换后 Network 面板没有新的 `_serverFn` 请求；
- 关于、工作、实习、经历时间线、博客、作品集、Material Icons 与仓库详情页均验证通过；
- `pnpm exec biome check`、`pnpm exec tsc --noEmit`、`pnpm build` 全部通过。

## 经验总结

1. 使用 Paraglide URL 策略时，不要让 `setLocale()` 直接触发整页跳转；应使用 `localizeHref()` 配合 Router 的 history API。
2. 同 canonical 路径的客户端切换需要关注 Router 的 stale 机制，合理配置 `staleTime`。
3. 在开启 React Compiler 的项目中，隐式读取全局状态的文案函数需要显式建立可追踪的依赖；`useM()` + `"use no memo"` 是一个有效方案。
4. 国际化不只是替换文案，数据字段、SEO 元信息和 JSON-LD 也要一起考虑。
5. 修改 `messages/*.json` 后要重新构建生成 `src/paraglide/*`，并验证 SSR 与客户端切换两条路径。

项目的完整记录见仓库中的 `docs/guides/i18n.md`。
