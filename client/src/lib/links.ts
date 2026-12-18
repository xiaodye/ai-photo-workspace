import { linkOptions } from '@tanstack/react-router'

/** 项目对外链接，落地页与页脚共用同一处地址。 */
export const GITHUB_URL = 'https://github.com/xiaodye/ai-photo-workspace'

export const WORKBENCH_ENTRY_LINK = linkOptions({ to: '/create' })
export const EDITOR_ENTRY_LINK = linkOptions({ to: '/editor/{-$sessionId}', params: {} })
export const AUTH_ENTRY_LINK = linkOptions({ to: '/auth' })

export const editorEntryLink = (sessionId?: string) =>
  linkOptions({ to: '/editor/{-$sessionId}', params: sessionId ? { sessionId } : {} })

// 分片 04 完成导出、批量与候选路由迁移后，只需替换此处过渡链接为强类型文件式路由。
export const MARKETING_ENTRY_LINK = linkOptions({ to: '/$', params: { _splat: 'marketing' } })
export const BATCH_ENTRY_LINK = linkOptions({ to: '/$', params: { _splat: 'batch' } })

export const marketingEntryLink = (sessionId: string) =>
  linkOptions({ to: '/$', params: { _splat: `marketing/${sessionId}` } })

export const candidatesEntryLink = (runId: string) =>
  linkOptions({ to: '/$', params: { _splat: `candidates/${runId}` } })

export type EntryLink = typeof WORKBENCH_ENTRY_LINK | typeof AUTH_ENTRY_LINK
