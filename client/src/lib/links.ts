import { linkOptions } from '@tanstack/react-router'

/** 项目对外链接，落地页与页脚共用同一处地址。 */
export const GITHUB_URL = 'https://github.com/xiaodye/ai-photo-workspace'

/** 登录与认证页共享入口；分片 03 落地 `/create` 后只需更新此处一处定义。 */
export const WORKBENCH_ENTRY_LINK = linkOptions({ to: '/$', params: { _splat: 'create' } })
export const AUTH_ENTRY_LINK = linkOptions({ to: '/auth' })

export type EntryLink = typeof WORKBENCH_ENTRY_LINK | typeof AUTH_ENTRY_LINK
