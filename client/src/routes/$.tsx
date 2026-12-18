import { createFileRoute, redirect } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// 分片 04 完成导出、批量与候选路由迁移前，临时兜底这三组尚未迁移的工作台路径。
const LEGACY_WORKBENCH_PATTERN =
  /^(?:marketing(?:\/[^/]+)?|batch(?:\/[^/]+)?|candidates\/[^/]+)$/

const LegacyApp = lazy(() => import('@/App'))

function isLegacyWorkbenchSplat(splat: string | undefined): boolean {
  return Boolean(splat && LEGACY_WORKBENCH_PATTERN.test(splat))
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
