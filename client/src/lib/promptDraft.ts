import { useSyncExternalStore } from 'react'

const KEY = 'retouch:prompt-draft'

const noopSubscribe = () => () => {}

/**
 * 落地页写入并回填的需求草稿，只活在当前标签页。
 *
 * @param text 文字内容或待展示的消息。
 */
export function savePromptDraft(text: string): void {
  if (typeof sessionStorage === 'undefined') return
  const value = text.trim()
  try {
    if (value) sessionStorage.setItem(KEY, value)
    else sessionStorage.removeItem(KEY)
  } catch {
    // 隐私模式下 sessionStorage 不可写，草稿丢失不影响主流程
  }
}

/**
 * 读取当前标签页的创作草稿，存储不可用时返回空字符串。
 *
 * @returns
 */
export function readPromptDraft(): string {
  if (typeof sessionStorage === 'undefined') return ''
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * 在客户端安全读取当前标签页的创作草稿；服务端渲染与初次水合阶段固定返回空字符串。
 *
 * @returns
 */
export function usePromptDraft(): string {
  return useSyncExternalStore(noopSubscribe, readPromptDraft, () => '')
}
