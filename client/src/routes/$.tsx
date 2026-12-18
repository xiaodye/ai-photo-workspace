import { createFileRoute, redirect } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// 分片 03/04 完成工作台迁移前，临时兜底未迁移的工作台路径，确保现有功能零回归。
const LEGACY_WORKBENCH_SEGMENTS = new Set(['create', 'editor', 'marketing', 'batch', 'candidates'])

const LegacyApp = lazy(() => import('@/App'))

function isLegacyWorkbenchSplat(splat: string | undefined): boolean {
  const firstSegment = splat?.split('/')[0]
  return Boolean(firstSegment && LEGACY_WORKBENCH_SEGMENTS.has(firstSegment))
}

export const Route = createFileRoute('/$')({
  ssr: ({ params }) => {
    if (params.status === 'success' && isLegacyWorkbenchSplat(params.value._splat)) {
      return false
    }
    return true
  },
  beforeLoad: ({ params }) => {
    if (!isLegacyWorkbenchSplat(params._splat)) {
      throw redirect({ to: '/', replace: true })
    }
  },
  component: LegacyWorkbenchBridge,
})

function LegacyWorkbenchBridge() {
  return (
    <Suspense
      fallback={
        <div className="text-muted flex h-screen items-center justify-center text-sm">加载中…</div>
      }
    >
      <LegacyApp />
    </Suspense>
  )
}
