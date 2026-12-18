import { Button, Input } from '@heroui/react'
import { Link, Navigate, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { z } from 'zod'

import BrandMark from '@/components/BrandMark'
import ThemeSwitcher from '@/components/ThemeSwitcher'
import { errorMessage, useAuthActions, useCurrentUser } from '@/hooks/useAuth'
import { WORKBENCH_ENTRY_LINK } from '@/lib/links'

type Mode = 'login' | 'register'
type Rules = { minLength?: number; maxLength?: number; pattern?: string; title?: string }

const authSearchSchema = z.object({
  mode: z.enum(['login', 'register']).optional().catch(undefined),
})

const COPY: Record<Mode, { title: string; submit: string; switchTo: Mode; switchHint: string }> = {
  login: { title: '登录', submit: '登录', switchTo: 'register', switchHint: '还没有账号？注册' },
  register: {
    title: '创建账号',
    submit: '注册并进入',
    switchTo: 'login',
    switchHint: '已有账号？登录',
  },
}

// 与后端 Credentials 一致，注册时先在浏览器拦下，不用等一次请求。登录不限长度，老账号也进得来。
const RULES: Record<Mode, { username: Rules; password: Rules }> = {
  login: { username: {}, password: {} },
  register: {
    username: {
      minLength: 3,
      maxLength: 32,
      pattern: '[\\p{L}\\p{N}_]{3,32}',
      title: '3–32 位字母、数字或下划线',
    },
    password: { minLength: 6, maxLength: 64, title: '6–64 位' },
  },
}

export const Route = createFileRoute('/auth')({
  validateSearch: authSearchSchema,
  component: AuthPage,
})

function AuthPage() {
  const { mode: searchMode } = Route.useSearch()
  const mode: Mode = searchMode ?? 'login'
  const copy = COPY[mode]

  const navigate = useNavigate({ from: Route.fullPath })
  const { user, isLoading } = useCurrentUser()
  const { login, register } = useAuthActions()
  const action = mode === 'login' ? login : register

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  if (!isLoading && user) {
    return <Navigate {...WORKBENCH_ENTRY_LINK} replace />
  }

  /**
   * 阻止表单刷新并提交当前模式的认证请求。
   *
   * @param event 当前浏览器或画布交互事件。
   */
  const submit = (event: FormEvent) => {
    event.preventDefault()
    action.mutate(
      { username, password },
      {
        onSuccess: () => void navigate({ ...WORKBENCH_ENTRY_LINK, replace: true }),
      },
    )
  }

  /**
   * 清除上次认证结果并切换登录或注册模式。
   */
  const switchMode = () => {
    action.reset()
    void navigate({ search: { mode: copy.switchTo } })
  }

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center px-6 py-12">
      <div className="absolute top-5 right-5 z-10">
        <ThemeSwitcher />
      </div>
      <div className="bg-glow absolute inset-x-0 top-0 h-[420px]" aria-hidden />

      <div className="relative w-full max-w-sm">
        <Link to="/" className="text-muted hover:text-ink mb-6 inline-flex items-center gap-2 text-sm">
          <span aria-hidden>←</span> 返回首页
        </Link>

        <div className="border-line bg-paper rounded-panel shadow-panel border p-8">
          <BrandMark size="sm">
            <span className="text-ink text-sm font-semibold">AI 营销素材工作台</span>
          </BrandMark>

          <h1 className="text-ink mt-6 text-2xl font-semibold tracking-tight">{copy.title}</h1>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field
              label="用户名"
              value={username}
              onChange={setUsername}
              autoComplete="username"
              placeholder="3–32 位字母、数字或下划线"
              rules={RULES[mode].username}
            />
            <Field
              label="密码"
              type="password"
              value={password}
              onChange={setPassword}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="至少 6 位"
              rules={RULES[mode].password}
            />

            {action.isError && <p className="text-danger text-sm">{errorMessage(action.error)}</p>}

            <Button
              type="submit"
              isDisabled={action.isPending}
              className="app-button bg-action hover:bg-action-hover rounded-control w-full py-2.5 text-sm font-medium text-action-foreground transition-colors disabled:opacity-50"
            >
              {action.isPending ? '处理中…' : copy.submit}
            </Button>
          </form>

          <Button
            type="button"
            variant="ghost"
            onClick={switchMode}
            className="app-button text-muted hover:text-brand-strong mt-5 p-0 text-sm transition-colors"
          >
            {copy.switchHint}
          </Button>
        </div>
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  placeholder,
  rules,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  autoComplete?: string
  placeholder?: string
  rules?: Rules
}) {
  return (
    <label className="block">
      <span className="text-muted mb-1.5 block text-sm">{label}</span>
      <Input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
        {...rules}
        className="border-line bg-paper text-ink placeholder:text-faint focus:border-brand rounded-control w-full border px-3.5 py-2.5 text-sm outline-none transition-colors"
      />
    </label>
  )
}
