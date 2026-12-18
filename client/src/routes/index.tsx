import { createFileRoute, useNavigate } from '@tanstack/react-router'

import CapabilityShowcase from '@/components/landing/CapabilityShowcase'
import DeliverySteps from '@/components/landing/DeliverySteps'
import LandingFooter from '@/components/landing/LandingFooter'
import LandingHeader from '@/components/landing/LandingHeader'
import LandingHero from '@/components/landing/LandingHero'
import StartBanner from '@/components/landing/StartBanner'
import { useCurrentUser } from '@/hooks/useAuth'
import { AUTH_ENTRY_LINK, WORKBENCH_ENTRY_LINK } from '@/lib/links'
import { savePromptDraft, usePromptDraft } from '@/lib/promptDraft'

export const Route = createFileRoute('/')({
  component: LandingPage,
})

function LandingPage() {
  const navigate = useNavigate()
  const { user } = useCurrentUser()
  const savedDraft = usePromptDraft()

  // 未登录一律先去登录页，登录态直接进工作台
  const entry = user
    ? { label: '进入工作台', link: WORKBENCH_ENTRY_LINK }
    : { label: '免费开始', link: AUTH_ENTRY_LINK }

  /**
   * 保存当前需求草稿后跳转创作入口。
   *
   * @param prompt 生成或处理图片的正向描述。
   */
  const start = (prompt: string) => {
    savePromptDraft(prompt)
    void navigate(entry.link)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <LandingHeader account={user?.username ?? null} />

      <main className="flex-1">
        <LandingHero savedDraft={savedDraft} submitLabel={entry.label} onStart={start} />
        <CapabilityShowcase />
        <DeliverySteps />
        <StartBanner label={entry.label} link={entry.link} />
      </main>

      <LandingFooter />
    </div>
  )
}
