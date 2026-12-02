import { Link } from '@tanstack/react-router'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import { formatTime } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/components/status-badge'
import type { ActionItem } from '../model'

/**
 * Pita "perlu tindakan" di puncak dashboard.
 *
 * Ditaruh paling atas karena inilah satu-satunya hal di layar ini yang bisa
 * customer kerjakan; angka KPI di bawahnya hanya informasi. Saat tidak ada
 * yang menunggu, pitanya menyusut jadi satu baris — bukan kartu besar berisi
 * "tidak ada data" yang memakan ruang layar ponsel.
 */
export function AttentionBand({ items }: { items: ActionItem[] }) {
  const t = useT()

  if (items.length === 0) {
    return (
      <div className='flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'>
        <CheckCircle2 className='size-4 shrink-0' aria-hidden />
        <p>{t('customerDashboard.actions.clear')}</p>
      </div>
    )
  }

  return (
    <section
      aria-labelledby='attention-heading'
      className='overflow-hidden rounded-xl border border-amber-300/70 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/25'
    >
      <div className='flex items-start gap-3 border-b border-amber-300/60 px-4 py-3 dark:border-amber-900/50'>
        <AlertTriangle
          className='mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400'
          aria-hidden
        />
        <div className='min-w-0'>
          <h2
            id='attention-heading'
            className='text-sm font-semibold text-amber-950 dark:text-amber-100'
          >
            {t('customerDashboard.actions.title')}
          </h2>
          <p className='text-xs text-amber-900/80 dark:text-amber-200/70'>
            {t('customerDashboard.actions.desc', { count: items.length })}
          </p>
        </div>
      </div>

      <ul className='divide-y divide-amber-300/50 dark:divide-amber-900/40'>
        {items.map(({ booking, reason, minutesLeft }) => (
          <li key={booking.id}>
            <Link
              to='/bookings/$bookingId'
              params={{ bookingId: booking.id }}
              className='group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-amber-100/60 focus-visible:bg-amber-100/60 focus-visible:outline-none dark:hover:bg-amber-900/20 dark:focus-visible:bg-amber-900/20'
            >
              <div className='min-w-0 flex-1 space-y-1'>
                <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                  <span className='font-mono text-xs font-medium text-amber-950 dark:text-amber-100'>
                    {booking.bookingCode}
                  </span>
                  <span className='text-xs text-amber-900/70 dark:text-amber-200/60'>
                    {formatTime(booking.startTime)}–
                    {formatTime(booking.endTime)}
                  </span>
                  <StatusBadge status={booking.status} />
                </div>
                <p className='text-sm text-amber-950 dark:text-amber-100'>
                  {t(
                    reason === 'incomplete'
                      ? 'customerDashboard.actions.incomplete'
                      : 'customerDashboard.actions.approval'
                  )}
                </p>
              </div>

              <div className='flex shrink-0 items-center gap-2'>
                <DeadlineChip minutesLeft={minutesLeft} />
                <ArrowRight
                  className='size-4 text-amber-800/70 transition-transform duration-200 group-hover:translate-x-0.5 dark:text-amber-300/70'
                  aria-hidden
                />
                <span className='sr-only'>
                  {t('customerDashboard.actions.open')}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Sisa waktu sebelum booking kedaluwarsa. Hanya tampil bila memang ada batas:
 * menampilkan "—" untuk booking tanpa batas menambah kolom tanpa isi.
 */
function DeadlineChip({ minutesLeft }: { minutesLeft: number | null }) {
  const t = useT()
  if (minutesLeft === null) return null

  const passed = minutesLeft <= 0

  return (
    <span
      className={cn(
        'hidden rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap sm:inline-flex',
        passed
          ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
          : 'border-amber-300 bg-amber-100/70 text-amber-900 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
      )}
    >
      {passed
        ? t('customerDashboard.actions.duePassed')
        : t('customerDashboard.actions.dueIn', { count: minutesLeft })}
    </span>
  )
}
