# 04: 迁移导出、批量与候选路由并清理旧版路由体系

**What to build:** 将剩余的营销导出（`/marketing` 及可选参数 `/marketing/:sessionId`）、批量处理（`/batch` 及可选参数 `/batch/:runId`）和候选结果（`/candidates/:runId`）页面迁入工作台文件式路由，并完成收缩清理：移除旧版路由库依赖、旧页面与布局目录（含未使用的占位页）以及旧版 SPA 入口，实现全站 100% 强类型文件式路由导航。

**Blocked by:** 03: 交付工作台纯客户端鉴权布局与创作/编辑路由

**Status:** ready-for-agent

- [ ] `/marketing`、`/marketing/:sessionId`、`/batch`、`/batch/:runId` 与 `/candidates/:runId` 全部以文件式路由正常工作，支持深层路径刷新与返回跳转
- [ ] 全站不再残留任何旧版路由库引用，旧路由依赖已从包配置与锁文件中移除
- [ ] 旧页面目录、旧布局目录及旧版 SPA 静态入口已彻底清理，无孤立死代码或悬空导入
- [ ] 全站各模块间的链接跳转与参数传递均通过编译期类型校验，前端代码检查与生产构建全部通过
