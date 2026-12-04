import type { DashboardCardMeta } from '@/features/dashboard-layout'

/**
 * Kartu tab Ringkasan, dalam urutan bawaan.
 *
 * Kuncinya sengaja string pendek yang stabil: mengubah judul atau mengganti
 * komponen tidak boleh mengubah susunan yang sudah tersimpan di akun orang.
 * Tab Dock dan Laporan tidak ikut — keduanya tampilan lain dari data yang sama,
 * dan mengurutkannya terpisah hanya membuat tiga tata letak untuk satu halaman.
 */
export const STAFF_CARDS: DashboardCardMeta[] = [
  { key: 'kpi', labelKey: 'dashboardLayout.card.kpi' },
  { key: 'docks', labelKey: 'dashboardLayout.card.docks' },
  { key: 'late', labelKey: 'dashboardLayout.card.late' },
  { key: 'schedule', labelKey: 'dashboardLayout.card.schedule' },
  { key: 'activity', labelKey: 'dashboardLayout.card.activity' },
  { key: 'charts', labelKey: 'dashboardLayout.card.charts' },
]
