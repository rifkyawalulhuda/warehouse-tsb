import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { CustomerReportDay, CustomerReportKpi } from '@/lib/api/types'
import { formatDate, formatDateShort } from '@/lib/format'
import { useLocale, useT } from '@/lib/i18n'
import { Card, CardContent } from '@/components/ui/card'
import { trendSummary } from '../model'

/**
 * Empat angka ringkasan 30 hari.
 *
 * Jumlahnya sengaja empat: layar ini dashboard operasional, bukan laporan.
 * Rincian lain (rata-rata proses, pemakaian slot, keterlambatan) tetap ada di
 * halaman Laporan, yang memang dibangun untuk dibaca perlahan.
 */
export function Metrics({
  kpi,
  range,
}: {
  kpi: CustomerReportKpi
  range: { from: string; to: string }
}) {
  const t = useT()
  const locale = useLocale()
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'id-ID')

  return (
    <section aria-labelledby='metrics-heading' className='space-y-3'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
        <h2 id='metrics-heading' className='text-sm font-semibold'>
          {t('customerDashboard.kpi.title')}
        </h2>
        <p className='text-xs text-muted-foreground'>
          {t('customerDashboard.kpi.window', {
            from: formatDate(`${range.from}T00:00:00.000Z`),
            to: formatDate(`${range.to}T00:00:00.000Z`),
          })}
        </p>
      </div>

      <div className='grid grid-cols-2 gap-3'>
        <Metric
          label={t('customerDashboard.kpi.trips')}
          value={nf.format(kpi.totalBookings)}
          hint={t('customerDashboard.kpi.tripsHint', {
            completed: nf.format(kpi.completed),
            cancelled: nf.format(kpi.cancelled),
            noShow: nf.format(kpi.noShow),
          })}
        />
        <Metric
          label={t('customerDashboard.kpi.onTime')}
          value={kpi.totalBookings > 0 ? `${kpi.onTimeRate}%` : '–'}
          hint={t('customerDashboard.kpi.onTimeHint')}
        />
        <Metric
          label={t('customerDashboard.kpi.wait')}
          value={
            kpi.totalBookings > 0 ? nf.format(kpi.averageWaitingMinutes) : '–'
          }
          unit={kpi.totalBookings > 0 ? t('duration.minutesShort') : undefined}
          hint={t('customerDashboard.kpi.waitHint')}
        />
        <Metric
          label={t('customerDashboard.kpi.turnaround')}
          value={
            kpi.totalBookings > 0
              ? nf.format(kpi.averageTurnaroundMinutes)
              : '–'
          }
          unit={kpi.totalBookings > 0 ? t('duration.minutesShort') : undefined}
          hint={t('customerDashboard.kpi.turnaroundHint')}
        />
      </div>
    </section>
  )
}

function Metric({
  label,
  value,
  unit,
  hint,
}: {
  label: string
  value: string
  unit?: string
  hint: string
}) {
  return (
    <Card>
      <CardContent className='space-y-1 p-4'>
        <p className='text-xs font-medium text-muted-foreground'>{label}</p>
        <p className='text-2xl font-semibold tracking-tight tabular-nums'>
          {value}
          {unit && (
            <span className='ms-1 text-sm font-normal text-muted-foreground'>
              {unit}
            </span>
          )}
        </p>
        <p className='text-xs text-muted-foreground'>{hint}</p>
      </CardContent>
    </Card>
  )
}

/**
 * Tren trip 14 hari terakhir.
 *
 * Hari tanpa booking sudah diisi nol oleh server, jadi lebar batang jujur
 * menggambarkan jeda — bukan hari kosong yang dilewati. Bila seluruh jendela
 * kosong, bingkai grafik diganti kalimat: sumbu kosong terlihat seperti
 * halaman rusak.
 */
export function TrendChart({ series }: { series: CustomerReportDay[] }) {
  const t = useT()
  const summary = trendSummary(series)

  if (summary.total === 0) {
    return (
      <Card>
        <CardContent className='space-y-2 p-5'>
          <h2 className='text-sm font-semibold'>
            {t('customerDashboard.trend.title')}
          </h2>
          <p className='rounded-lg border border-dashed px-3 py-8 text-center text-sm text-muted-foreground'>
            {t('customerDashboard.trend.empty')}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className='space-y-3 p-5'>
        <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
          <h2 className='text-sm font-semibold'>
            {t('customerDashboard.trend.title')}
          </h2>
          <p className='text-xs text-muted-foreground'>
            {t('customerDashboard.trend.desc', { count: summary.total })}
          </p>
        </div>

        {/* Ringkasan untuk pembaca layar: tinggi batang tidak terbaca. */}
        <p className='sr-only'>
          {t('customerDashboard.trend.aria', {
            total: summary.total,
            peak: summary.peak,
            date: formatDate(`${summary.peakDate}T00:00:00.000Z`),
          })}
        </p>

        <div className='h-56 w-full' aria-hidden>
          <ResponsiveContainer width='100%' height='100%'>
            <BarChart
              data={series.map((day) => ({
                ...day,
                label: formatDateShort(`${day.date}T00:00:00.000Z`),
              }))}
              margin={{ top: 4, right: 4, bottom: 0, left: -18 }}
            >
              <CartesianGrid strokeDasharray='3 3' vertical={false} />
              <XAxis
                dataKey='label'
                tickLine={false}
                axisLine={false}
                fontSize={11}
                minTickGap={16}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                fontSize={11}
                width={36}
              />
              <Tooltip
                cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                formatter={(value) => [
                  String(value),
                  t('customerDashboard.trend.tooltip'),
                ]}
              />
              <Bar
                dataKey='total'
                fill='var(--chart-1)'
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
