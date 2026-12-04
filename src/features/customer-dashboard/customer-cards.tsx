import type { DashboardCardMeta } from '@/features/dashboard-layout'
import type { CustomerSummaryResponse } from '@/lib/api/types'
import { InfoCard } from './components/info-card'
import { Metrics, TrendChart } from './components/metrics'
import { OnSiteCard } from './components/on-site-card'
import type { OnSiteItem } from './model'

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

export type CustomerCardProps = {
  onSite: OnSiteItem[]
  summary: CustomerSummaryResponse | undefined
}

export function CustomerCard({
  cardKey,
  props,
}: {
  cardKey: string
  props: CustomerCardProps
}) {
  switch (cardKey) {
    case 'info':
      return <InfoCard />
    case 'onsite':
      return <OnSiteCard items={props.onSite} />
    case 'metrics':
      return props.summary ? (
        <Metrics kpi={props.summary.kpi} range={props.summary.range} />
      ) : null
    case 'trend':
      return <TrendChart series={props.summary?.trend.series ?? []} />
    default:
      return null
  }
}
