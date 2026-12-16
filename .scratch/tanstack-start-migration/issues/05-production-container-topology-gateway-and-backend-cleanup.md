# 05: 切换生产容器拓扑、引入 Nginx 同源网关并清理后端静态托管

**What to build:** 完成前后端生产运行架构切换：将容器构建改造为支持前端 Nitro Node 服务与后端 Python 服务的单文件多目标构建，引入轻量 Nginx 同源网关继续占用宿主机 `7302` 端口（同源转发 `/api/` 支持 25 MB 上传、转发 `/events/` 关闭代理缓冲并支持 660 秒以上 SSE 长连接、其余页面请求转发至前端 SSR 服务），并在后端移除静态前端托管兜底逻辑与相关配置。完成后，通过 Compose 部署模式启动即可在 `7302` 端口端到端提供 SSR 页面、API、大文件上传与 SSE 服务。

**Blocked by:** 04: 迁移导出、批量与候选路由并清理旧版路由体系

**Status:** ready-for-agent

- [ ] 后端已移除静态前端文件托管兜底路由与对应目录配置，`/api/*` 与 `/events/*` 未知路径继续返回标准 JSON 404，后端代码检查与全套 `pytest` 回归测试全部通过
- [ ] 统一多目标容器构建可分别成功构建前端 Nitro SSR 镜像与后端 Python 镜像，容器运行不依赖开发依赖
- [ ] Compose 部署编排包含同源网关、前端 SSR、后端 API 与后台 Worker 四个服务，对外统一由网关承接宿主 `7302` 端口，且配置校验通过
- [ ] 经由网关 `7302` 端口实测验证：`GET /` 与 `GET /auth` 返回 SSR HTML，`GET /editor/smoke` 返回 200 HTML 壳，`/api/health` 与 Cookie 登录态正常，20 MB 图片上传不被网关拦截，`/events/runs/:runId` SSE 流无缓冲实时到达
