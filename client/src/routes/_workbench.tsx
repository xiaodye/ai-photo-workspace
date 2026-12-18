import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Download, Images, Pencil, Sparkles } from 'lucide-react'
import { useState } from 'react'

import AccountMenu from '@/components/AccountMenu'
import BrandMark from '@/components/BrandMark'
import ModelSettingsDialog from '@/components/ModelSettingsDialog'
import ToastHost from '@/components/ToastHost'
import { currentUserQueryOptions, useAuthActions, useCurrentUser } from '@/hooks/useAuth'
import {
  BATCH_ENTRY_LINK,
  EDITOR_ENTRY_LINK,
  MARKETING_ENTRY_LINK,
  WORKBENCH_ENTRY_LINK,
} from '@/lib/links'
import { useModelSettingsUi } from '@/stores/modelSettings'

const NAV_ITEMS = [
  { prefix: '/create', link: WORKBENCH_ENTRY_LINK, label: '创作', icon: Sparkles },
  { prefix: '/editor', link: EDITOR_ENTRY_LINK, label: '编辑', icon: Pencil },
  { prefix: '/marketing', link: MARKETING_ENTRY_LINK, label: '导出', icon: Download },
  { prefix: '/batch', link: BATCH_ENTRY_LINK, label: '批量', icon: Images },
] as const

export const Route = createFileRoute('/_workbench')({
  ssr: false,
  beforeLoad: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(currentUserQueryOptions)
    } catch {
      throw redirect({ to: '/auth', replace: true })
    }
  },
  pendingComponent: WorkbenchPending,
  component: WorkbenchLayout,
})

function WorkbenchPending() {
  return (
    <div className="text-muted flex h-screen items-center justify-center text-sm">加载中…</div>
  )
}

/** 工作台外壳：左侧导航通过按钮展开或收起。 */
function WorkbenchLayout() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const { user } = useCurrentUser()
  const { logout } = useAuthActions()
  const [navOpen, setNavOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const settingsOpen = useModelSettingsUi((state) => state.open)
  const setSettingsOpen = useModelSettingsUi((state) => state.setOpen)

  /**
   * 退出当前登录状态并回到落地页。
   */
  const signOut = () =>
    logout.mutate(undefined, { onSuccess: () => void navigate({ to: '/', replace: true }) })

  return (
    <div className="flex h-screen overflow-hidden">
      <nav className="relative z-30 w-16 shrink-0" aria-label="工作台">
        <div
          data-account-open={accountMenuOpen}
          data-nav-open={navOpen}
          className="group border-line bg-paper absolute inset-y-0 left-0 flex w-16 flex-col overflow-hidden border-r py-4 transition-[width,box-shadow] duration-200 data-[nav-open=true]:w-52 data-[nav-open=true]:shadow-panel data-[account-open=true]:w-52 data-[account-open=true]:shadow-panel data-[account-open=true]:transition-none"
        >
          <Link to="/" aria-label="返回落地页" title="返回落地页" className="mb-6 block px-5">
            <BrandMark size="sm">
              <span className="text-ink truncate text-sm font-semibold opacity-0 transition-opacity group-data-[nav-open=true]:opacity-100 group-data-[account-open=true]:opacity-100">
                AI 营销素材工作台
              </span>
            </BrandMark>
          </Link>

          <ul className="flex flex-1 flex-col gap-1 px-2">
            {NAV_ITEMS.map((item) => {
              const isActive =
                pathname === item.prefix || pathname.startsWith(`${item.prefix}/`)
              return (
                <li key={item.prefix}>
                  <Link
                    {...item.link}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={`rounded-control flex h-11 w-11 items-center gap-3 px-3 text-sm transition-colors group-data-[nav-open=true]:w-full group-data-[account-open=true]:w-full ${
                      isActive
                        ? 'bg-brand-soft text-brand-strong font-medium'
                        : 'text-muted hover:bg-soft hover:text-ink'
                    }`}
                  >
                    <item.icon size={20} strokeWidth={1.7} className="shrink-0" aria-hidden />
                    <span className="hidden truncate group-data-[nav-open=true]:block group-data-[account-open=true]:block">
                      {item.label}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>

          <div className="border-line mt-2 space-y-1 border-t px-2 pt-3">
            <button
              type="button"
              aria-label={navOpen || accountMenuOpen ? '收起侧栏' : '展开侧栏'}
              aria-expanded={navOpen || accountMenuOpen}
              title={navOpen || accountMenuOpen ? '收起侧栏' : '展开侧栏'}
              onClick={() => {
                setNavOpen(!(navOpen || accountMenuOpen))
                setAccountMenuOpen(false)
              }}
              className="text-muted hover:bg-soft hover:text-ink rounded-control flex h-11 w-11 shrink-0 items-center gap-3 px-3 text-sm transition-colors group-data-[nav-open=true]:w-full group-data-[account-open=true]:w-full"
            >
              {navOpen || accountMenuOpen ? (
                <ChevronLeft size={20} strokeWidth={1.7} className="shrink-0" aria-hidden />
              ) : (
                <ChevronRight size={20} strokeWidth={1.7} className="shrink-0" aria-hidden />
              )}
              <span className="hidden truncate group-data-[nav-open=true]:block group-data-[account-open=true]:block">
                收起侧栏
              </span>
            </button>
            <AccountMenu
              username={user?.username}
              onSignOut={signOut}
              onOpenSettings={() => {
                setAccountMenuOpen(false)
                setSettingsOpen(true)
              }}
              isSigningOut={logout.isPending}
              isOpen={accountMenuOpen}
              onOpenChange={setAccountMenuOpen}
            />
          </div>
        </div>
      </nav>

      <main className="min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
      <ModelSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <ToastHost />
    </div>
  )
}
