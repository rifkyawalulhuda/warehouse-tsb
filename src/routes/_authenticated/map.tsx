import { createFileRoute } from '@tanstack/react-router'
import { RequireAuth } from '@/components/require-auth'
import { LiveMapPage } from '@/features/live-map'

export const Route = createFileRoute('/_authenticated/map')({
  component: () => (
    <RequireAuth roles={['ADMIN']}>
      <LiveMapPage />
    </RequireAuth>
  ),
})
