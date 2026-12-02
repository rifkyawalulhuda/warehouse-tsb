import { createFileRoute } from '@tanstack/react-router'
import { RequireAuth } from '@/components/require-auth'
import { CustomerDashboardPage } from '@/features/customer-dashboard'

/**
 * Beranda customer. Rute terpisah dari `/dashboard` milik Admin karena isinya
 * memang berbeda jenis: Admin melihat seluruh gudang, customer hanya data
 * perusahaannya sendiri. Menyatukannya di satu URL berarti satu komponen harus
 * bercabang per peran dan satu `RequireAuth` menerima dua peran yang tidak
 * berbagi data apa pun.
 */
export const Route = createFileRoute('/_authenticated/home')({
  component: () => (
    <RequireAuth roles={['CUSTOMER']}>
      <CustomerDashboardPage />
    </RequireAuth>
  ),
})
