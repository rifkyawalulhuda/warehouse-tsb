import type { CustomerSummaryResponse } from '@/lib/api/types'
import { InfoCard } from './components/info-card'
import { Metrics, TrendChart } from './components/metrics'
import { OnSiteCard } from './components/on-site-card'
import type { OnSiteItem } from './model'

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
