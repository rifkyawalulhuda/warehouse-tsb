import type { DashboardCardMeta } from '@/features/dashboard-layout'

/**
 * Kartu Beranda yang boleh diatur customer.
 *
 * Pita tindakan dan jadwal berikutnya sengaja TIDAK ada di sini: keduanya
 * memberi tahu hal yang kalau terlewat membuat truk ditolak di gerbang. Urutan
 * yang bisa diubah adalah sisanya — konteks dan informasi, bukan peringatan.
 */
export const CUSTOMER_CARDS: DashboardCardMeta[] = [
  { key: 'info', labelKey: 'dashboardLayout.card.info' },
  { key: 'onsite', labelKey: 'dashboardLayout.card.onsite' },
  { key: 'metrics', labelKey: 'dashboardLayout.card.metrics' },
  { key: 'trend', labelKey: 'dashboardLayout.card.trend' },
]
