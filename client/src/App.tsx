import { useNavigate as useStartNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'

import RequireAuth from '@/layouts/RequireAuth'
import WorkbenchLayout from '@/layouts/WorkbenchLayout'
import BatchPage from '@/pages/BatchPage'
import CandidatesPage from '@/pages/CandidatesPage'
import CreatePage from '@/pages/CreatePage'
import EditorPage from '@/pages/EditorPage'
import MarketingPage from '@/pages/MarketingPage'

function HandOffToStart({ to }: { to: '/' | '/auth' }) {
  const navigate = useStartNavigate()

  useEffect(() => {
    void navigate({ to, replace: true })
  }, [navigate, to])

  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HandOffToStart to="/" />} />
        <Route path="/auth" element={<HandOffToStart to="/auth" />} />

        <Route element={<RequireAuth />}>
          <Route element={<WorkbenchLayout />}>
            <Route path="/create" element={<CreatePage />} />
            <Route path="/editor" element={<EditorPage />} />
            <Route path="/editor/:sessionId" element={<EditorPage />} />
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
