import { createFileRoute } from '@tanstack/react-router'
import { RequireAuth } from '@/components/require-auth'
import { CustomerMapPage } from '@/features/live-map/customer'

export const Route = createFileRoute('/_authenticated/warehouse-map')({
  component: () => (
    <RequireAuth roles={['CUSTOMER']}>
      <CustomerMapPage />
    </RequireAuth>
  ),
})
