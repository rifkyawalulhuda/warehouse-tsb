import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CalendarPlus, RefreshCw } from 'lucide-react'
import { fetchMyBookings, fetchMySummary } from '@/lib/api/endpoints'
import type { Booking } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useNow } from '@/hooks/use-now'
import { useRealtimeSync } from '@/hooks/use-realtime'
import { Button } from '@/components/ui/button'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import { pickNextBooking } from '@/features/bookings/booking-view'
import { NextBookingCard } from '@/features/bookings/components/next-booking-card'
import {
  EmptyLayoutNotice,
  LayoutSheet,
  LayoutTrigger,
  useDashboardLayout,
} from '@/features/dashboard-layout'
import { AttentionBand } from './components/attention-band'
import { CustomerCard, type CustomerCardProps } from './customer-cards'
import { CUSTOMER_CARDS } from './customer-cards-meta'
import { actionItems, onSiteItems } from './model'

/** Referensi tetap: `?? []` membuat array baru tiap render dan memicu ulang memo. */
const NO_BOOKINGS: Booking[] = []

/**
 * Dashboard customer: halaman pertama setelah masuk.
 *
 * Isinya dipilih menurut pertanyaan yang benar-benar dibawa customer saat
 * membuka aplikasi — "apa yang harus saya kerjakan", "di mana truk saya",
 * "kapan truk berikutnya" — bukan menurut angka apa yang mudah dijumlahkan.
 * Karena itu pita tindakan ada di atas, dan KPI 30 hari di bawah sebagai
 * konteks, bukan sebagai bintang halaman.
 *
 * Sumber data dipisah dua: `/reports/my/summary` (jendela tetap, dihitung
 * server) dan daftar booking aktif yang sama dengan halaman Jadwal Saya. Tidak
 * ada angka yang dihitung ulang di sini yang sudah dihitung server, kecuali
 * yang memang butuh waktu berjalan ("menunggu 24 menit").
 */
export function CustomerDashboardPage() {
  useRealtimeSync()
  const t = useT()
  const now = useNow()
  const [sheetOpen, setSheetOpen] = useState(false)
  const layout = useDashboardLayout('CUSTOMER_HOME', CUSTOMER_CARDS)

  const summary = useQuery({
    queryKey: ['reports', 'my', 'summary'],
    queryFn: fetchMySummary,
  })
  const bookings = useQuery({
    queryKey: ['bookings', 'my', 'active'],
    queryFn: () => fetchMyBookings('active'),
  })

  const active = useMemo(() => bookings.data ?? NO_BOOKINGS, [bookings.data])
  const actions = useMemo(() => actionItems(active, now), [active, now])
  const onSite = useMemo(() => onSiteItems(active, now), [active, now])
  // Truk yang sudah di gudang punya kartunya sendiri ("Truk Anda di gudang"),
  // jadi ia bukan "jadwal berikutnya": `pickNextBooking` memilih booking yang
  // belum berakhir, termasuk yang sedang berjalan — akibatnya jam besar di
  // kartu itu menghitung mundur ke negatif untuk truk yang sudah masuk.
  const next = useMemo(() => {
    const taken = new Set([
      ...actions.map((item) => item.booking.id),
      ...onSite.map((item) => item.booking.id),
    ])
    return pickNextBooking(
      active.filter((booking) => !taken.has(booking.id)),
      now
    )
  }, [active, actions, onSite, now])

  const isBusy = summary.isPending || bookings.isPending
  const isRefreshing = !isBusy && (summary.isFetching || bookings.isFetching)

  const refreshAll = () => {
    void summary.refetch()
    void bookings.refetch()
  }

  const cardProps: CustomerCardProps = {
    onSite,
    summary: summary.data,
  }

  return (
    <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
      <PageHeader
        title={t('customerDashboard.title')}
        eyebrow={summary.data?.customer.name}
        description={t('customerDashboard.subtitle', {
          name: summary.data?.customer.name ?? '',
        })}
        actions={
          <>
            <Button
              variant='outline'
              size='icon'
              className='size-9'
              onClick={refreshAll}
              disabled={isRefreshing}
              aria-label={t('dashboard.refreshAria')}
              title={t('dashboard.refresh')}
            >
              <RefreshCw
                className={cn('size-4', isRefreshing && 'animate-spin')}
              />
            </Button>
            <Button size='sm' className='h-9' asChild>
              <Link to='/bookings/new'>
                <CalendarPlus className='size-4' />
                {t('customerDashboard.next.create')}
              </Link>
            </Button>
            <LayoutTrigger onClick={() => setSheetOpen(true)} />
          </>
        }
      />

      <LayoutSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        ordered={layout.ordered}
        hidden={layout.hidden}
        isSaving={layout.isSaving}
        onMove={layout.move}
        onToggle={layout.toggle}
        onReset={layout.reset}
        note={t('dashboardLayout.note.customer')}
      />

      {isBusy ? (
        <LoadingBlock label={t('customerDashboard.loading')} />
      ) : summary.isError || bookings.isError ? (
        <ErrorBlock
          error={summary.error ?? bookings.error}
          onRetry={refreshAll}
        />
      ) : (
        <>
          {/* Pita tindakan dan jadwal berikutnya tidak pernah ikut diurutkan:
              keduanya peringatan yang kalau terkubur membuat truk ditolak. */}
          <AttentionBand items={actions} />

          {next ? (
            <NextBookingCard booking={next} now={now} />
          ) : (
            <NextBookingEmpty hasWaiting={actions.length > 0} />
          )}

          {layout.isLoading ? null : layout.visible.length === 0 ? (
            <EmptyLayoutNotice onOpen={() => setSheetOpen(true)} />
          ) : (
            layout.visible.map((card) => (
              <Fragment key={card.key}>
                <CustomerCard cardKey={card.key} props={cardProps} />
              </Fragment>
            ))
          )}
        </>
      )}
    </Main>
  )
}

/**
 * Tanpa booking berikutnya, blok besar "tidak ada data" hanya memakan layar.
 * Satu baris dengan tombol pembuat booking lebih berguna — terutama karena
 * customer yang membuka dashboard tanpa jadwal biasanya justru ingin membuat
 * booking.
 *
 * `hasWaiting` membedakan "belum punya booking sama sekali" dari "semua
 * booking berikutnya sedang menunggu tindakan". Kalimat pertama akan berbohong
 * di kasus kedua: customer justru punya booking, hanya saja belum bisa jalan.
 */
function NextBookingEmpty({ hasWaiting }: { hasWaiting: boolean }) {
  const t = useT()
  return (
    <div className='flex flex-col gap-3 rounded-xl border border-dashed px-4 py-5 sm:flex-row sm:items-center sm:justify-between'>
      <div className='space-y-0.5'>
        <p className='text-sm font-medium'>
          {t('customerDashboard.next.title')}
        </p>
        <p className='text-sm text-muted-foreground'>
          {t(
            hasWaiting
              ? 'customerDashboard.next.waiting'
              : 'customerDashboard.next.empty'
          )}
        </p>
      </div>
      <Button variant='outline' size='sm' className='shrink-0' asChild>
        <Link to='/bookings/new'>
          <CalendarPlus className='size-4' />
          {t('customerDashboard.next.create')}
        </Link>
      </Button>
    </div>
  )
}
