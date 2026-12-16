# 02: 搭建 TanStack Start 1.0 + Nitro 运行时、根外壳与公开 SSR 路由

**What to build:** 将前端工程原地升级为 TanStack Start 1.0 + Nitro + 文件式路由架构，搭建全站根文档外壳（保留暗色主题绘制前防闪白脚本、Tailwind v4 与 HeroUI v3 样式、经路由上下文共享的 QueryClient 以及开发环境专用 Router Devtools），并将落地页 `/` 与登录注册页 `/auth`（含基于 Zod 的 `mode` 查询参数强类型校验，以及未知页面路径兜底重定向至 `/`）交付为服务端渲染路由。本地开发继续在 `127.0.0.1:7301` 代理 `/api` 与 `/events`，使公开页面完整具备 SSR 渲染与客户端交互能力。

**Blocked by:** 01: 预重构共享认证查询配置与首屏 SSR 安全的本地存储读取

**Status:** ready-for-agent

- [ ] 前端依赖已升级为 TanStack Start 1.0、TanStack Router、开发环境 Router Devtools、Nitro 与 Zod，且锁文件保持同步
- [ ] 自动生成的路由类型树文件纳入版本控制，且代码检查与格式化规则正确忽略该生成文件，运行检查无误报
- [ ] 开发态继续监听 `127.0.0.1:7301` 并保持 `/api` 与 `/events` 同源代理；生产构建成功产出可独立启动的 Nitro SSR 产物
- [ ] 请求 `/` 与 `/auth` 返回 HTTP 200 的服务端渲染 HTML（包含主题预初始化脚本与页面主体结构），浏览器打开后水合无控制台报错且暗色/浅色主题无闪白
- [ ] 落地页导航链接、`/auth?mode=register` 与 `/auth?mode=login` 切换、已登录用户自动跳转及未知路径回退至 `/` 行为正常
- [ ] 前端代码检查与生产构建全部通过
