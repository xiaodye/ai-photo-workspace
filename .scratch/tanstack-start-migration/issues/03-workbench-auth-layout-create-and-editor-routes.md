# 03: 交付工作台纯客户端鉴权布局与创作/编辑路由

**What to build:** 建立工作台无路径布局路由，整组统一关闭 SSR（`ssr: false`）以彻底隔离 Konva 画布及浏览器宿主 API，并在 `beforeLoad` 中复用共享认证查询选项拦截未登录访问、直接重定向至 `/auth`；同时迁移工作台侧栏导航外壳（含模型设置弹窗、账号菜单与消息提示宿主）、创作页 `/create` 以及编辑器路由 `/editor` 和可选参数 `/editor/:sessionId`（含编辑器工具栏与会话侧栏导航）。完成后，用户可端到端完成登录拦截、进入创作页、打开 Konva 画布修图并接收实时 SSE 任务进度流。

**Blocked by:** 02: 搭建 TanStack Start 1.0 + Nitro 运行时、根外壳与公开 SSR 路由

**Status:** ready-for-agent

- [ ] 未登录访问 `/create`、`/editor` 或 `/editor/:sessionId` 时，在工作台布局加载前即由 `beforeLoad` 拦截并重定向至 `/auth`
- [ ] 已登录用户可正常渲染工作台侧栏布局，导航项根据当前路径正确高亮，退出登录与模型密钥设置弹窗功能正常
- [ ] 创作页上传与生图入口正常跳转至对应编辑或候选路由，`/editor` 与 `/editor/:sessionId` 均支持可选会话参数与深层刷新
- [ ] 编辑器内的 Konva 画布、原图对比图标、图层面板、选区交互、会话侧栏切换与 `/events/runs/:runId` 实时 SSE 进度推送完全正常
- [ ] 整个工作台路由在 SSR 生产构建与运行期间不触发任何 Konva 或浏览器全局对象服务端报错
- [ ] 前端代码检查与生产构建全部通过
