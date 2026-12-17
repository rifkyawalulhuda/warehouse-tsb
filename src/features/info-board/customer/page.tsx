/**
 * Halaman Papan Informasi customer: `/info` dan `/info/$itemId`.
 *
 * Satu komponen untuk kedua rute. Di layar lebar keduanya tampil berdampingan:
 * daftar menempel di kiri, bacaan di kanan, dan item pertama terpilih otomatis
 * saat belum ada id. Di layar sempit keduanya adalah dua layar penuh — daftar
 * saja di `/info`, bacaan saja di `/info/$itemId` — sehingga berpindah item
 * menumpuk riwayat dan tombol kembali peramban bekerja seperti biasa.
 *
 * Penyaring (`jenis`, `q`) tinggal di URL. Daftar tetap memakai urutan server;
 * yang dipotong hanya item yang tidak cocok. Item yang sedang dibaca selalu
 * dicari di papan penuh, jadi penyaring yang menyembunyikannya tidak mencabut
 * bacaan dari kolom kanan.
 */
import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Clock, RefreshCw } from 'lucide-react'
import { fetchInfoBoard } from '@/lib/api/endpoints'
import type { InfoKind } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { useSetPageTitle } from '@/context/page-title-provider'
import { useIsDesktop } from '@/hooks/use-media-query'
import { InfoList } from '@/features/info-board/customer/components/list'
import { InfoReader } from '@/features/info-board/customer/components/reader'
import {
  countInfoByKind,
  filterInfoItems,
  findInfoItem,
  kindFromParam,
  kindToParam,
  nextInfoItem,
  parseInfoSearch,
  type InfoSearch,
} from '@/features/info-board/customer/lib'
import { INFO_QUERY_KEY } from '@/features/info-board/customer/use-mark-read'

/** Empat jam: papan jarang berubah, dan halaman ini juga dimuat ulang saat fokus. */
const REFETCH_MS = 4 * 60_000
const STALE_MS = 60_000

/** Grid dua kolom di lg; di bawahnya hanya satu kolom yang terlihat. */
const GRID =
  'lg:grid lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] lg:gap-8'

export function InfoPage({
  activeId,
  search,
  onNavigate,
  onSearchChange,
}: {
  activeId?: string
  search: InfoSearch
  onNavigate: (id: string) => void
  onSearchChange: (next: InfoSearch) => void
}) {
  const t = useT()
  const isDesktop = useIsDesktop()

  const board = useQuery({
    queryKey: INFO_QUERY_KEY,
    queryFn: fetchInfoBoard,
    staleTime: STALE_MS,
    refetchInterval: REFETCH_MS,
    refetchOnWindowFocus: true,
  })

  const items = useMemo(() => board.data?.items ?? [], [board.data])
  const kind = kindFromParam(search.jenis)
  const query = search.q ?? ''

  const filtered = useMemo(
    () => filterInfoItems(items, { q: query, kind }),
    [items, query, kind]
  )
  const counts = useMemo(() => countInfoByKind(items), [items])

  // Dari papan penuh, bukan hasil saringan: penyaring tidak boleh mencabut
  // bacaan yang sedang terbuka dari kolom kanan.
  const active = findInfoItem(items, activeId)
  const next = nextInfoItem(filtered, activeId)

  useSetPageTitle(active ? active.title : t('infoPage.title'))

  // Di layar lebar `/info` tanpa id tidak boleh memperlihatkan kolom kanan
  // kosong; item pertama dipilih dan URL diganti supaya bisa ditautkan.
  useEffect(() => {
    if (!isDesktop || activeId || board.isPending) return
    const first = filtered[0]
    if (first) onNavigate(first.id)
  }, [isDesktop, activeId, board.isPending, filtered, onNavigate])

  const changeFilter = (patch: { jenis?: InfoKind | null; q?: string }) => {
    const nextKind = patch.jenis === undefined ? kind : patch.jenis
    onSearchChange(
      parseInfoSearch({
        jenis: nextKind ? kindToParam(nextKind) : undefined,
        q: patch.q !== undefined ? patch.q : query,
      })
    )
  }

  const listColumn = (
    <section
      aria-label={t('infoPage.listLabel')}
      className='min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pr-1'
    >
      {board.data && (
        <p className='mb-3 hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex'>
          <Clock className='size-3.5' aria-hidden />
          {t('customerDashboard.info.hours', {
            open: board.data.operatingHours.open,
            close: board.data.operatingHours.close,
          })}
        </p>
      )}
      <InfoList
        items={filtered}
        totalCount={items.length}
        kind={kind}
        query={query}
        activeId={activeId}
        search={search}
        counts={counts}
        onKindChange={(nextKind) => changeFilter({ jenis: nextKind })}
        onQueryChange={(nextQuery) => changeFilter({ q: nextQuery })}
        onReset={() => onSearchChange({})}
      />
    </section>
  )

  if (!activeId) {
    return (
      <div className='space-y-6'>
        <PageHeader
          title={t('infoPage.title')}
          description={t('infoPage.description')}
        />

        {board.isPending ? (
          <div
            className='space-y-3'
            role='status'
            aria-label={t('infoBoard.loading')}
          >
            <Skeleton className='h-11 w-full' />
            <Skeleton className='h-16 w-full' />
            <Skeleton className='h-16 w-full' />
            <Skeleton className='h-16 w-full' />
          </div>
        ) : board.isError ? (
          <ErrorBlock onRetry={() => void board.refetch()} />
        ) : (
          <div className={isDesktop ? GRID : undefined}>
            {listColumn}
            {isDesktop && (
              <section
                aria-label={t('infoPage.readerLabel')}
                className='min-w-0'
              >
                <p className='rounded-lg border border-dashed px-5 py-8 text-sm text-muted-foreground'>
                  {t('infoPage.selectHint')}
                </p>
              </section>
            )}
          </div>
        )}

        <LiveRegion
          text={active ? t('infoPage.reading', { title: active.title }) : ''}
        />
      </div>
    )
  }

  return (
    <div className='space-y-6'>
      {board.isPending ? (
        <div className='space-y-3'>
          <Skeleton className='h-11 w-40 lg:h-10' />
          <Skeleton className='h-64 w-full' />
        </div>
      ) : board.isError ? (
        <ErrorBlock onRetry={() => void board.refetch()} />
      ) : active ? (
        isDesktop ? (
          <div className={GRID}>
            {listColumn}
            <section className='min-w-0'>
              <InfoReader
                key={active.id}
                item={active}
                nextItem={next}
                search={search}
              />
            </section>
          </div>
        ) : (
          <section aria-label={t('infoPage.readerLabel')} className='min-w-0'>
            <InfoReader
              key={active.id}
              item={active}
              nextItem={next}
              search={search}
            />
          </section>
        )
      ) : (
        <NotFound search={search} />
      )}

      <LiveRegion
        text={active ? t('infoPage.reading', { title: active.title }) : ''}
      />
    </div>
  )
}

function ErrorBlock({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  return (
    <div
      role='alert'
      className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed px-5 py-6'
    >
      <p className='text-sm text-muted-foreground'>{t('infoPage.error')}</p>
      <Button variant='outline' size='sm' onClick={onRetry}>
        <RefreshCw aria-hidden />
        {t('common.retry')}
      </Button>
    </div>
  )
}

function NotFound({ search }: { search: InfoSearch }) {
  const t = useT()
  return (
    <div className='rounded-lg border border-dashed px-5 py-10 text-center'>
      <h1 className='text-base font-semibold'>{t('infoPage.notFound')}</h1>
      <p className='mx-auto mt-1 max-w-md text-sm text-muted-foreground'>
        {t('infoPage.notFoundHint')}
      </p>
      <div className='mt-4'>
        <Button asChild variant='outline'>
          <Link to='/info' search={search} replace>
            {t('infoPage.notFoundAction')}
          </Link>
        </Button>
      </div>
    </div>
  )
}

function LiveRegion({ text }: { text: string }) {
  return (
    <p className='sr-only' aria-live='polite'>
      {text}
    </p>
  )
}
