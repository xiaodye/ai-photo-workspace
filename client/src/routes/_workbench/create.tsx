import { createFileRoute, useNavigate } from '@tanstack/react-router'

import AssetLibrary from '@/components/AssetLibrary'
import GenerateForm from '@/components/GenerateForm'
import ImageDropzone from '@/components/ImageDropzone'
import ModelKeyNotice from '@/components/ModelKeyNotice'
import { useAssetLibrary, useUploadAsset } from '@/hooks/useAssets'
import { errorMessage } from '@/hooks/useAuth'
import { useModelSettings } from '@/hooks/useModelSettings'
import { useGenerate } from '@/hooks/useRun'
import { useCreateSession } from '@/hooks/useSessions'
import { candidatesEntryLink } from '@/lib/links'
import { readPromptDraft, savePromptDraft } from '@/lib/promptDraft'

export const Route = createFileRoute('/_workbench/create')({
  component: CreatePage,
})

function CreatePage() {
  const navigate = useNavigate()
  const { data: groups = [], isPending } = useAssetLibrary()
  const upload = useUploadAsset()
  const generate = useGenerate()
  const createSession = useCreateSession()
  const { ready } = useModelSettings()

  /**
   * 以选中的素材建立会话并进入编辑器。
   *
   * @param assetId 用于创建编辑会话的素材标识。
   */
  const openEditor = (assetId: string) =>
    createSession.mutate(
      { current_asset_id: assetId },
      {
        onSuccess: (session) =>
          void navigate({ to: '/editor/{-$sessionId}', params: { sessionId: session.id } }),
      },
    )

  return (
    <div className="mx-auto max-w-4xl px-8 py-10">
      <h1 className="text-ink mb-6 text-2xl font-semibold tracking-tight">创作</h1>

      <ModelKeyNotice className="mb-4" />

      <GenerateForm
        defaultPrompt={readPromptDraft()}
        pending={generate.isPending}
        blocked={!ready}
        onSubmit={(input) =>
          generate.mutate(input, {
            /**
             * 请求成功后同步关联状态并执行后续界面操作。
             *
             * @param run 关联的后台任务或提示动作。
             */
            onSuccess: (run) => {
              savePromptDraft('')
              void navigate(candidatesEntryLink(run.id))
            },
          })
        }
      />
      {generate.isError && (
        <p className="text-danger mt-2 text-sm">{errorMessage(generate.error)}</p>
      )}

      <section className="mt-10">
        <h2 className="text-muted mb-3 text-sm font-medium">上传已有图片</h2>
        <ImageDropzone
          onFile={(file) => upload.mutate(file, { onSuccess: (asset) => openEditor(asset.id) })}
          disabled={upload.isPending || createSession.isPending}
        />
        {upload.isError && (
          <p className="text-danger mt-2 text-sm">{errorMessage(upload.error)}</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-muted mb-3 text-sm font-medium">历史素材</h2>

        {isPending ? (
          <p className="text-faint text-sm">加载中…</p>
        ) : groups.length === 0 ? (
          <p className="text-faint text-sm">还没有素材，先描述画面或上传一张图片。</p>
        ) : (
          <AssetLibrary
            groups={groups}
            onOpenSession={(sessionId) =>
              void navigate({ to: '/editor/{-$sessionId}', params: { sessionId } })
            }
            onOpenAsset={openEditor}
          />
        )}
      </section>
    </div>
  )
}
