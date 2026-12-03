/**
 * Papan Informasi di Beranda customer.
 *
 * Tampilan baca-saja dari item yang ditulis Admin. Server sudah menyaring
 * (aktif, terbit, belum kedaluwarsa, gudang) dan mengurutkan
 * (sematkan → jenis → urutan → terbit), jadi kartu ini hanya memotong daftar
 * dan memberi jalan ke sheet berisi seluruhnya.
 *
 * Kegagalan memuat papan sengaja tidak memakai `ErrorBlock` halaman: papan
 * adalah informasi tambahan, dan pesan galat di sini tidak boleh menggantikan
 * booking berikutnya atau truk yang sedang di gudang.
 */
import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BookOpen, Clock, Megaphone } from 'lucide-react'
import { fetchInfoBoard } from '@/lib/api/endpoints'
import type { InfoItem, InfoKind } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { infoKindLabelKey, isInfoUnread } from '@/features/info-board/shared'
import { InfoSheet } from './info-sheet'

/** Kartu ringkas: tiga baris cukup untuk melihat bahwa ada yang baru. */
const CARD_LIMIT = 3

/** Empat jam. Papan jarang berubah; lima menit membuat socket tetangga sia-sia. */
const REFETCH_MS = 4 * 60_000

const KIND_ICON: Record<InfoKind, typeof Megaphone> = {
  ANNOUNCEMENT: Megaphone,
  HOURS: Clock,
  GUIDE: BookOpen,
}

/**
 * Bentuk tetap (lebar, tinggi) kartu: sementara memuat, gagal, kosong, atau
 * terisi, tingginya sama. Tanpa ini papan yang memuat terlambat menggeser
 * booking berikutnya dan KPI ke bawah tepat saat mata sedang membaca.
 * Tiga baris ringkas = 3 × 4.25rem, judul = 3.5rem.
 */
const CARD_HEIGHT = { minHeight: '16.25rem' } as const

export function InfoCard() {
  const t = useT()
  // `undefined` = sheet tertutup; id = sheet dibuka pada item itu (atau
  // `'all'` untuk "Lihat semua"). Id dipakai karena item teratas bisa berubah
  // setelah refetch, sementara sheet harus tetap menunjuk item yang dibuka.
  const [openId, setOpenId] = useState<string | null>(null)
  // Tombol yang membuka sheet; fokus dikembalikan ke sini saat sheet ditutup.
  const triggerRef = useRef<HTMLButtonElement | null>(null)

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

  return (
    <>
      <Card style={CARD_HEIGHT} className='flex flex-col'>
        <CardHeader className='flex flex-row flex-wrap items-center justify-between gap-2 pb-2'>
          <CardTitle className='flex items-center gap-2 text-sm'>
            <Megaphone className='size-4 text-muted-foreground' aria-hidden />
            {t('customerDashboard.info.title')}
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
                    <button
                      type='button'
                      onClick={(event) => {
                        triggerRef.current = event.currentTarget
                        setOpenId(item.id)
                      }}
                      className='group flex w-full items-center gap-3 rounded-md px-1 py-2.5 text-start transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none'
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
                    </button>
                  </li>
                ))}
              </ul>

              {items.length > CARD_LIMIT && (
                <div className='pt-1'>
                  <Button
                    variant='ghost'
                    size='sm'
                    className='h-8 px-2'
                    onClick={(event) => {
                      triggerRef.current = event.currentTarget
                      setOpenId('all')
                    }}
                  >
                    {t('customerDashboard.info.viewAll')}
                    <ArrowRight />
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {openId && board.data && (
        <InfoSheet
          open
          board={board.data}
          initialId={openId === 'all' ? null : openId}
          onOpenChange={(next) => {
            if (next) return
            setOpenId(null)
            // Sheet di-unmount saat tertutup, jadi Radix tidak sempat
            // mengembalikan fokus; tombol pembuka dipegang di sini.
            requestAnimationFrame(() => triggerRef.current?.focus())
          }}
        />
      )}
    </>
  )
}

function KindIcon({ kind }: { kind: InfoKind }) {
  const Icon = KIND_ICON[kind]
  return (
    <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground'>
      <Icon className='size-4' aria-hidden />
    </span>
  )
}

/**
 * Titik "BARU". Hanya penanda visual — pembaca layar membaca kata yang sama
 * dari teks tersembunyi, karena titik berwarna tidak berarti apa-apa.
 */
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

/**
 * Urutan sheet: semua item tetap dalam urutan server, KECUALI pengumuman
 * yang belum dibaca, yang naik ke atas kelompok pengumumannya.
 *
 * Server tidak bisa mengurutkan menurut "sudah dibaca" tanpa join per akun,
 * dan itu urutan untuk SEMUA akun — padahal yang menentukan "BARU" adalah
 * pembaca ini. Sisanya (jam kantor, panduan, urutan antar-jenis, sematan)
 * tidak disentuh: memindahkan item ke luar jenisnya berarti merebut
 * keputusan rangkaian Admin.
 */
export function sortInfoItems<T extends Pick<InfoItem, 'kind' | 'read'>>(
  items: T[]
): T[] {
  const indices = items
    .map((item, index) => (item.kind === 'ANNOUNCEMENT' ? index : -1))
    .filter((index) => index !== -1)
  if (indices.length === 0) return items

  // Pengumuman hanya bisa dipindah di dalam bloknya sendiri. Bloknya harus
  // bersambung menurut urutan server; bila tidak, urutan dibiarkan apa adanya
  // daripada menebak posisi yang benar.
  const first = indices[0]
  const last = indices[indices.length - 1]
  if (last - first + 1 !== indices.length) return items

  const announcements = items.slice(first, last + 1)
  const ordered = [
    ...announcements.filter((item) => item.read === false),
    ...announcements.filter((item) => item.read !== false),
  ]
  return [...items.slice(0, first), ...ordered, ...items.slice(last + 1)]
}
