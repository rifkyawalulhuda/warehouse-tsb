/**
 * Papan Informasi di Beranda customer — kartu ringkas, pintu masuk ke `/info`.
 *
 * Tampilan baca-saja dari item yang ditulis Admin. Server sudah menyaring
 * (aktif, terbit, belum kedaluwarsa, gudang) dan mengurutkan
 * (sematkan → jenis → urutan → terbit), jadi kartu ini hanya memotong daftar
 * dan membawa pembaca ke halaman papan.
 *
 * Kegagalan memuat papan sengaja tidak memakai `ErrorBlock` halaman: papan
 * adalah informasi tambahan, dan pesan galat di sini tidak boleh menggantikan
 * booking berikutnya atau truk yang sedang di gudang.
 */
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Clock, Megaphone } from 'lucide-react'
import { fetchInfoBoard } from '@/lib/api/endpoints'
import type { InfoKind } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  infoKindIcon,
  infoKindLabelKey,
  isInfoUnread,
} from '@/features/info-board/shared'
import {
  sortInfoItems,
  unreadAnnouncementCount,
} from '@/features/info-board/customer/lib'

/** Kartu ringkas: tiga baris cukup untuk melihat bahwa ada yang baru. */
const CARD_LIMIT = 3

/** Empat jam. Papan jarang berubah; lima menit membuat socket tetangga sia-sia. */
const REFETCH_MS = 4 * 60_000

/**
 * Bentuk tetap (lebar, tinggi) kartu: sementara memuat, gagal, kosong, atau
 * terisi, tingginya sama. Tanpa ini papan yang memuat terlambat menggeser
 * booking berikutnya dan KPI ke bawah tepat saat mata sedang membaca.
 * Tiga baris ringkas = 3 × 4.25rem, judul = 3.5rem.
 */
const CARD_HEIGHT = { minHeight: '16.25rem' } as const

export function InfoCard() {
  const t = useT()

  const board = useQuery({
    queryKey: ['info'],
    queryFn: fetchInfoBoard,
    staleTime: 60_000,
    refetchInterval: REFETCH_MS,
    refetchOnWindowFocus: true,
  })

  const items = useMemo(() => board.data?.items ?? [], [board.data])
  const sorted = useMemo(() => sortInfoItems(items), [items])
  const visible = sorted.slice(0, CARD_LIMIT)
  const unreadCount = unreadAnnouncementCount(items)

  return (
    <Card style={CARD_HEIGHT} className='flex flex-col'>
      <CardHeader className='flex flex-row flex-wrap items-center justify-between gap-2 pb-2'>
        <CardTitle className='flex items-center gap-2 text-sm'>
          <Megaphone className='size-4 text-muted-foreground' aria-hidden />
          {t('customerDashboard.info.title')}
          {unreadCount > 0 && (
            <span className='ml-0.5 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300'>
              {t('customerDashboard.info.unread', { count: unreadCount })}
            </span>
          )}
        </CardTitle>

        {board.data && (
          <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
            <Clock className='size-3.5' aria-hidden />
            {t('customerDashboard.info.hours', {
              open: board.data.operatingHours.open,
              close: board.data.operatingHours.close,
            })}
          </p>
        )}
      </CardHeader>

      <CardContent className='space-y-1'>
        {board.isPending ? (
          <div className='space-y-2 py-1' aria-label={t('infoBoard.loading')}>
            <Skeleton className='h-9 w-full' />
            <Skeleton className='h-9 w-full' />
            <Skeleton className='h-9 w-full' />
          </div>
        ) : board.isError ? (
          <div className='flex flex-wrap items-center justify-between gap-2 py-2'>
            <p className='text-sm text-muted-foreground'>
              {t('customerDashboard.info.error')}
            </p>
            <Button
              variant='outline'
              size='sm'
              onClick={() => void board.refetch()}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className='py-2 text-sm text-muted-foreground'>
            {t('customerDashboard.info.empty')}
          </p>
        ) : (
          <>
            <ul className='divide-y divide-border'>
              {visible.map((item) => (
                <li key={item.id}>
                  <Link
                    to='/info/$itemId'
                    params={{ itemId: item.id }}
                    className='group flex min-h-11 w-full items-center gap-3 rounded-md px-1 py-2.5 text-start transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                  >
                    <KindIcon kind={item.kind} />
                    <span className='min-w-0 flex-1'>
                      <span className='flex items-center gap-2'>
                        <span className='truncate text-sm font-medium'>
                          {item.title}
                        </span>
                        {isInfoUnread(item) && <NewDot />}
                      </span>
                      <span className='line-clamp-1 text-xs text-muted-foreground'>
                        {t(infoKindLabelKey[item.kind])}
                        {item.body ? ` · ${item.body}` : ''}
                      </span>
                    </span>
                    <ArrowRight
                      className='size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5'
                      aria-hidden
                    />
                    <span className='sr-only'>
                      {t('customerDashboard.info.open')}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {items.length > CARD_LIMIT && (
              <div className='pt-1'>
                <Button
                  variant='ghost'
                  size='sm'
                  className='h-8 px-2'
                  asChild
                >
                  <Link to='/info'>
                    {t('customerDashboard.info.viewAll')}
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function KindIcon({ kind }: { kind: InfoKind }) {
  const Icon = infoKindIcon[kind]
  return (
    <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground'>
      <Icon className='size-4' aria-hidden />
    </span>
  )
}

function NewDot() {
  const t = useT()
  return (
    <span
      data-testid='info-new'
      className='inline-flex shrink-0 items-center gap-1'
    >
      <span
        className='size-2 rounded-full bg-sky-500 dark:bg-sky-400'
        aria-hidden
      />
      <span className='text-[11px] font-semibold text-sky-700 dark:text-sky-300'>
        {t('customerDashboard.info.new')}
      </span>
    </span>
  )
}
