import { Link } from '@tanstack/react-router'
import { ArrowRight, MapPin, Truck } from 'lucide-react'
import { useLocale, useT } from '@/lib/i18n'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { StatusBadge } from '@/components/status-badge'
import { dockLabel } from '@/features/bookings/booking-view'
import type { OnSiteItem } from '../model'

/**
 * Truk customer yang sedang di gudang.
 *
 * Ini satu-satunya bagian dashboard yang berubah tanpa halaman dimuat ulang,
 * jadi judulnya memakai titik hidup — tanpa penanda itu customer tidak tahu
 * apakah daftar ini masih berjalan atau sisa saat halaman dibuka.
 */
export function OnSiteCard({ items }: { items: OnSiteItem[] }) {
  const t = useT()
  const locale = useLocale()

  return (
    <Card>
      <CardHeader>
        <div className='flex items-center gap-2'>
          <CardTitle className='text-base'>
            {t('customerDashboard.onsite.title')}
          </CardTitle>
          {items.length > 0 && <LiveDot />}
        </div>
        <CardDescription>{t('customerDashboard.onsite.desc')}</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-6 text-sm text-muted-foreground'>
            <Truck className='size-4 shrink-0' aria-hidden />
            {t('customerDashboard.onsite.empty')}
          </p>
        ) : (
          <ul className='divide-y'>
            {items.map(({ booking, phase, minutes }) => (
              <li key={booking.id}>
                <Link
                  to='/bookings/$bookingId'
                  params={{ bookingId: booking.id }}
                  className='group flex items-center gap-3 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none'
                >
                  <div className='min-w-0 flex-1 space-y-1'>
                    <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                      <span className='truncate text-sm font-semibold'>
                        {booking.licensePlate ?? booking.truckType.truckName}
                      </span>
                      <StatusBadge status={booking.status} />
                    </div>
                    <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
                      <span className='inline-flex items-center gap-1'>
                        <MapPin className='size-3.5' aria-hidden />
                        {dockLabel(booking, locale)}
                      </span>
                      <span className='tabular-nums'>
                        {phaseLabel(phase, minutes, t)}
                      </span>
                    </div>
                  </div>
                  <ArrowRight
                    className='size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5'
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

type Translate = ReturnType<typeof useT>

function phaseLabel(
  phase: OnSiteItem['phase'],
  minutes: number | null,
  t: Translate
): string {
  if (minutes === null) return t('customerDashboard.onsite.justNow')

  switch (phase) {
    case 'processing':
      return t('customerDashboard.onsite.processing', { count: minutes })
    case 'assigned':
      return t('customerDashboard.onsite.assigned', { count: minutes })
    case 'waiting':
      return t('customerDashboard.onsite.waiting', { count: minutes })
  }
}

function LiveDot() {
  return (
    <span className='relative flex size-2'>
      <span className='absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none' />
      <span className='relative inline-flex size-2 rounded-full bg-emerald-500' />
    </span>
  )
}
