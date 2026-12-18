import { linkOptions } from '@tanstack/react-router'

/** 项目对外链接，落地页与页脚共用同一处地址。 */
export const GITHUB_URL = 'https://github.com/xiaodye/ai-photo-workspace'

export const WORKBENCH_ENTRY_LINK = linkOptions({ to: '/create' })
export const EDITOR_ENTRY_LINK = linkOptions({
  to: '/editor/{-$sessionId}',
  params: { sessionId: undefined },
})
export const MARKETING_ENTRY_LINK = linkOptions({
  to: '/marketing/{-$sessionId}',
  params: { sessionId: undefined },
})
export const BATCH_ENTRY_LINK = linkOptions({
  to: '/batch/{-$runId}',
  params: { runId: undefined },
})
export const AUTH_ENTRY_LINK = linkOptions({ to: '/auth' })

export const editorEntryLink = (sessionId?: string) =>
  linkOptions({ to: '/editor/{-$sessionId}', params: { sessionId } })

export const marketingEntryLink = (sessionId?: string) =>
  linkOptions({ to: '/marketing/{-$sessionId}', params: { sessionId } })

export const batchEntryLink = (runId?: string) =>
  linkOptions({ to: '/batch/{-$runId}', params: { runId } })

export const candidatesEntryLink = (runId: string) =>
  linkOptions({ to: '/candidates/$runId', params: { runId } })

export type EntryLink = typeof WORKBENCH_ENTRY_LINK | typeof AUTH_ENTRY_LINK
