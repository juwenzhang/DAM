# 视觉素材库（本地 Decor Kit）

位置：`src/components/decor/`。纯 CSS / SVG 实现，零外部资源，双主题自动适配。

| 组件 | 用途 | 放置要求 |
| --- | --- | --- |
| `<Petals />` | 飘落花瓣粒子 | 父容器需 `relative`，组件自带 overflow-hidden |
| `<Ambient />` | hero 环境光晕 | 父容器需 `relative` |
| `<CatEars />` | 头像猫耳装饰 | 绝对定位在头像环上方，父容器需 `relative` |
| `<Ornament />` | section 分隔饰件 | 直接放入 section 之间 |

## 规则

- 颜色一律走 CSS 变量（`--sakura` / `--ember` / `--ink` 等），暗/光主题自动联动
- 动画受全局 `prefers-reduced-motion` 规则自动停用
- 粒子参数在 `petals.tsx` 的 `PETALS` 常量里，改数量/节奏直接编辑数组（固定数组，避免 hydration 不一致）

## 接入 ImageKit（未来）

接上 ImageKit 后，把组件内部替换为 CDN 资源即可，对外 API 保持不变：

```tsx
// 例如 Petals 内部改为 <img src={imagekitUrl("decor/petal.webp")} ...>
```

原则：组件是「素材的引用口」，页面只 import 组件，不直接写资源路径。

## 社交分享图（OG Image）

- 文件：`public/og.png`
- 规格：1200 × 630（Open Graph / Twitter `summary_large_image` 推荐尺寸）
- 用途：全站默认 `og:image` / `twitter:image`，由 `src/lib/seo.ts` 拼成绝对 URL；文章 frontmatter 的 `coverImage` 非空时会覆盖它
- 内容：深棕暖色渐变背景 + `DAM` 标题 + `luhanxin 的个人开发枢纽` + 站点栏目说明 + `bg1.jpg` / `bg2.jpg` 手帐拼贴主视觉 + 圆形头像徽章 + `dam.luhanxin.com`
- 生成脚本：`scripts/generate-og.mjs`（sharp 渲染 SVG，使用 `pnpm generate-og` 重新生成）
- 更新时机：更换头像、站点名称、主视觉配色、`bg1` / `bg2` 或文案定位时重新生成；生成后按 `docs/guides/seo-geo.md` 第 6 节验证 `og:image` 输出
- 头像资源：`public/avatar.png`（400×400，同时用作 favicon / apple-touch-icon / 首屏 preload 图片；文件扩展名为 `.png`，实际编码为 JPEG，脚本按 `image/jpeg` 嵌入 SVG）