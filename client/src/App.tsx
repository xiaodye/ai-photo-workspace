import { useNavigate as useStartNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useParams as useLegacyParams } from 'react-router-dom'

import RequireAuth from '@/layouts/RequireAuth'
import WorkbenchLayout from '@/layouts/WorkbenchLayout'
import { editorEntryLink } from '@/lib/links'
import BatchPage from '@/pages/BatchPage'
import CandidatesPage from '@/pages/CandidatesPage'
import MarketingPage from '@/pages/MarketingPage'

function HandOffToStart({ to }: { to: '/' | '/auth' | '/create' }) {
  const navigate = useStartNavigate()

  useEffect(() => {
    void navigate({ to, replace: true })
  }, [navigate, to])

  return null
}

function HandOffEditorToStart() {
  const { sessionId } = useLegacyParams()
  const navigate = useStartNavigate()

  useEffect(() => {
    void navigate({ ...editorEntryLink(sessionId), replace: true })
  }, [navigate, sessionId])

  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HandOffToStart to="/" />} />
        <Route path="/auth" element={<HandOffToStart to="/auth" />} />
        <Route path="/create" element={<HandOffToStart to="/create" />} />
        <Route path="/editor" element={<HandOffEditorToStart />} />
        <Route path="/editor/:sessionId" element={<HandOffEditorToStart />} />

        <Route element={<RequireAuth />}>
          <Route element={<WorkbenchLayout />}>
            <Route path="/marketing" element={<MarketingPage />} />
            <Route path="/marketing/:sessionId" element={<MarketingPage />} />
            <Route path="/batch" element={<BatchPage />} />
            <Route path="/batch/:runId" element={<BatchPage />} />
            <Route path="/candidates/:runId" element={<CandidatesPage />} />
          </Route>
        </Route>

        <Route path="*" element={<HandOffToStart to="/" />} />
      </Routes>
    </BrowserRouter>
  )
}
