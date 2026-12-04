import { ActivityFeed } from './components/activity-feed'
import { ArrivalChart, TurnaroundChart } from './components/charts'
import { DockGrid } from './components/dock-grid'
import { KpiCards, type KpiItem } from './components/kpi-cards'
import { LateQueue } from './components/late-queue'
import { ScheduleTable } from './components/schedule-table'

export type StaffCardProps = {
  kpiItems: KpiItem[]
  docks: Parameters<typeof DockGrid>[0]['docks']
  late: Parameters<typeof LateQueue>[0]['rows']
  schedule: Parameters<typeof ScheduleTable>[0]['rows']
  activity: Parameters<typeof ActivityFeed>[0]['items']
  date: string
  arrivals: Parameters<typeof ArrivalChart>[0]['data'] | undefined
  /** Tren proses harian dari rentang minggu; kosong = pakai `todayByDay`. */
  weekByDay: Parameters<typeof TurnaroundChart>[0]['data'] | undefined
  todayByDay: Parameters<typeof TurnaroundChart>[0]['data'] | undefined
  onAssign: () => void
}

/**
 * Satu kartu, selebar penuh.
 *
 * Sebelumnya kartu duduk berpasangan (denah dock + antrean terlambat 4:3).
 * Begitu urutan boleh diubah per kartu, pasangan itu tidak punya arti lagi —
 * kartu yang dipindah harus bisa berdiri sendiri.
 */
export function StaffCard({ cardKey, props }: { cardKey: string; props: StaffCardProps }) {
  switch (cardKey) {
    case 'kpi':
      return <KpiCards items={props.kpiItems} />
    case 'docks':
      return <DockGrid docks={props.docks} />
    case 'late':
      return <LateQueue rows={props.late} onAssign={props.onAssign} />
    case 'schedule':
      return <ScheduleTable date={props.date} rows={props.schedule} onAssign={props.onAssign} />
    case 'activity':
      return <ActivityFeed items={props.activity} />
    case 'charts':
      return props.arrivals ? (
        <div className='grid gap-4 xl:grid-cols-2'>
          <ArrivalChart data={props.arrivals} />
          <TurnaroundChart data={props.weekByDay ?? props.todayByDay ?? []} />
        </div>
      ) : null
    default:
      return null
  }
}
