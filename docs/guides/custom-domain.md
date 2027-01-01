# 自定义域名实操记录（dam.luhanxin.com）

本文记录把 DAM 从 Vercel 默认域名 `https://dam-two-chi.vercel.app` 迁移到自有域名 `https://dam.luhanxin.com` 的实际操作、配置值与避坑点。

- 域名注册 / DNS 托管：火山引擎云解析 DNS（`luhanxin.com`）
- 应用托管：Vercel 项目 `dam-two-chi`
- 目标生产地址：`https://dam.luhanxin.com`
- 记录日期：2026-12-20

## 1. 最终状态一览

| 项目                     | 值                                                       |
| ------------------------ | -------------------------------------------------------- |
| Vercel 域名              | `dam.luhanxin.com`（Production）                         |
| DNS 记录类型             | `CNAME`                                                  |
| DNS 主机记录             | `dam`                                                    |
| DNS 记录值（本项目实际） | `8160b6317ed9e48f.vercel-dns-017.com`                    |
| TTL                      | 600                                                      |
| 站点环境变量             | `VITE_SITE_URL=https://dam.luhanxin.com`                 |
| 代码默认回退             | `src/lib/seo.ts` 默认回退到 `https://dam.luhanxin.com`   |
| 原默认地址               | `https://dam-two-chi.vercel.app`（保留，不作为规范域名） |

> 记录值必须以 Vercel **Settings → Domains** 页面当时显示的 CNAME 完整值为准；不同项目的子域通常会分配不同值，不要照抄旧教程的 `cname.vercel-dns.com`。

> 测试环境使用独立子域名 `https://test.dam.luhanxin.com`（绑定 `test` 分支），DNS 主机记录为 `test.dam`，其域名与环境变量配置见 `docs/guides/development.md`「测试环境域名（test.dam.luhanxin.com）」。

## 2. 实际操作步骤

### 2.1 在 Vercel 添加自定义域名

1. 打开 Vercel Dashboard → 进入 DAM 项目 → **Settings** → **Domains**。
2. 输入 `dam.luhanxin.com` → **Add**。
3. 添加后 Vercel 显示 `Invalid Configuration`（尚未配置 DNS 时的正常状态），并在 **DNS Records** 区域给出需要添加的记录。
4. 本项目当时显示：

   | Type  | Name  | Value                                 |
   | ----- | ----- | ------------------------------------- |
   | CNAME | `dam` | `8160b6317ed9e48f.vercel-dns-017.com` |

5. 复制这条记录值，进入下一步。

### 2.2 在火山引擎云解析 DNS 添加 CNAME

1. 登录火山引擎控制台 → **域名与网站** → **云解析 DNS** → 进入 `luhanxin.com` 的解析设置。
2. 检查 `dam` 主机记录下是否已有 A / AAAA / 旧 CNAME 记录；如有冲突先删除或修改。
3. 新增记录：
   - 记录类型：`CNAME`
   - 主机记录：`dam`
   - 解析线路：默认
   - 记录值：`8160b6317ed9e48f.vercel-dns-017.com`（末尾不加点）
   - TTL：600
4. 保存后等待生效（通常几分钟到几十分钟）。
5. 本机验证解析：

   ```bash
   dig dam.luhanxin.com CNAME +short
   # 期望输出类似：
   # 8160b6317ed9e48f.vercel-dns-017.com.
   ```

6. 回到 Vercel **Settings → Domains** 刷新，等待状态变为 **Valid Configuration**。SSL 证书由 Vercel 自动签发，无需手动上传。
7. 浏览器访问 `https://dam.luhanxin.com` 确认页面可打开。

> 如果 `luhanxin.com` 的 NS 不在火山引擎，需要到实际托管 DNS 的服务商处添加同样的 CNAME 记录。
> 子域名不需要再添加 A 记录；`dam` 下只保留这一条 CNAME 即可。

### 2.3 配置站点环境变量并重新部署

1. Vercel 项目 → **Settings** → **Environment Variables** → 新增 / 修改：
   - Key：`VITE_SITE_URL`
   - Value：`https://dam.luhanxin.com`
   - 环境：勾选 Production（Preview 可按需同样填写）
2. 保存后到 **Deployments** 对最新提交执行 **Redeploy**。
   - `VITE_SITE_URL` 是 Vite 构建期变量，只在构建时写入产物，修改后必须重新构建。
3. 代码侧同步：
   - `src/lib/seo.ts` 中 `VITE_SITE_URL` 的默认回退已改为 `https://dam.luhanxin.com`，即使环境变量遗漏也不会回退到旧域名。
   - `.env.example` 示例同步为 `https://dam.luhanxin.com`。

### 2.4 验证

域名生效并重新部署后执行：

```bash
# 1. DNS 解析
dig dam.luhanxin.com CNAME +short

# 2. 首页 SEO 输出
curl -s https://dam.luhanxin.com/ | grep -E '<title>|canonical|og:image'

# 3. 动态站点文件
curl -s https://dam.luhanxin.com/robots.txt
curl -s https://dam.luhanxin.com/sitemap.xml | head
curl -s https://dam.luhanxin.com/llms.txt | head
```

验收标准：

- [ ] `dam.luhanxin.com` 在 Vercel Domains 显示 `Valid Configuration`
- [ ] `https://dam.luhanxin.com` 正常渲染，HTTPS 无证书警告
- [ ] 首页及各页面 `canonical`、`og:image` 为 `https://dam.luhanxin.com/...`
- [ ] `robots.txt` 中 `Sitemap: https://dam.luhanxin.com/sitemap.xml`
- [ ] `sitemap.xml`、`llms.txt` 内链接均为新域名
- [ ] 博客详情、作品集详情、404 页面在自定义域名下状态正常

### 2.5 搜索引擎收录

1. 在 Google Search Console 添加资源 `https://dam.luhanxin.com`，验证所有权（DNS TXT 或 HTML 标签）。
2. 提交 `https://dam.luhanxin.com/sitemap.xml`。
3. 在 Bing Webmaster Tools 添加同一域名并提交 sitemap。
4. 原 `dam-two-chi.vercel.app` 可保留访问，但规范域名以页面输出的 `canonical` 为准。

## 3. 常见问题

### Vercel 显示 `Invalid Configuration`

按可能性排查：

1. DNS 记录值填成了旧的 `cname.vercel-dns.com`，应改为 Vercel 页面显示的项目专属值（如本项目的 `8160b6317ed9e48f.vercel-dns-017.com`）。
2. 记录类型填错（应为 `CNAME`，主机记录为 `dam`），或 `dam` 下存在冲突的 A / AAAA 记录。
3. 记录值末尾多了点或多了空格。
4. DNS 尚未传播：等待几分钟到几十分钟，用 `dig dam.luhanxin.com CNAME +short` 确认。
5. `luhanxin.com` 的 NS 并未托管在火山引擎，需去实际 DNS 服务商配置。
6. 配置生效后 Vercel 页面刷新有延迟，可点击域名旁的刷新按钮或等待自动检查。

### 域名能打开但页面 canonical / og:image 仍是旧域名

- 检查 Vercel 环境变量 `VITE_SITE_URL` 是否设置并作用于 Production。
- 环境变量修改后必须 **Redeploy**，旧的构建产物不会自动更新。
- 确认部署分支为 `main`（Production 分支）。

### 改了 DNS 后本地仍解析到旧地址

- 本地 DNS 缓存或运营商缓存导致，等待 TTL 过期，或用 `dig @8.8.8.8 dam.luhanxin.com CNAME +short` 对比。

## 4. 回滚方案

- 域名层：删除火山引擎 `dam` 的 CNAME 记录即可停止解析（不影响 Vercel 默认域名）。
- 站点层：`https://dam-two-chi.vercel.app` 始终保留可用，可作为应急入口。
- 代码层：若临时需要切回默认域名，设置 `VITE_SITE_URL=https://dam-two-chi.vercel.app` 并重新构建即可，无需改代码。

## 5. 相关文件

- `src/lib/seo.ts`：站点地址读取、canonical / OG / sitemap 生成
- `src/routes/robots[.]txt.ts`、`src/routes/sitemap[.]xml.ts`、`src/routes/llms[.]txt.ts`：动态站点文件
- `.env.example`：环境变量示例
- `docs/guides/development.md`：开发指南与自定义域名简明步骤
- `docs/guides/seo-geo.md`：SEO / GEO SOP
- `docs/adr/ep-2-seo-geo-route-states.md`：SEO / GEO 与路由体验决策
