import { createFileRoute } from '@tanstack/react-router'
import { RequireAuth } from '@/components/require-auth'
import { InfoBoardPage } from '@/features/info-board'

export const Route = createFileRoute('/_authenticated/info-board')({
  component: () => (
    <RequireAuth roles={['ADMIN']}>
      <InfoBoardPage />
    </RequireAuth>
  ),
})
