/**
 * Kolom daftar Papan Informasi.
 *
 * Komponen ini bodoh: penyaringan dan pengurutan sudah dilakukan halaman
 * (`filterInfoItems`, urutan server). Tugasnya hanya menampilkan pil jenis,
 * kotak cari, dan daftar per tanggal — cukup sempit untuk dibaca di samping
 * artikel, dan cukup tinggi target sentuhnya untuk ponsel.
 */
import { Link } from '@tanstack/react-router'
import { ChevronRight, Pin, Search, X } from 'lucide-react'
import type { InfoItem, InfoKind } from '@/lib/api/types'
import { localeToIntl, useLocale, useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  INFO_KINDS,
  infoKindIcon,
  infoKindLabelKey,
  isInfoUnread,
} from '@/features/info-board/shared'
import { useIsDesktop } from '@/hooks/use-media-query'
import {
  dateRail,
  type InfoSearch,
} from '@/features/info-board/customer/lib'

/** Kotak cari dan pil jenis. */
function InfoFilters({
  counts,
  kind,
  query,
  onKindChange,
  onQueryChange,
}: {
  counts: Record<InfoKind | 'all', number>
  kind: InfoKind | null
  query: string
  onKindChange: (kind: InfoKind | null) => void
  onQueryChange: (q: string) => void
}) {
  const t = useT()

  return (
    <div className='space-y-3'>
      <div className='relative'>
        <Search
          className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          aria-hidden
        />
        <input
          type='text'
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-label={t('infoPage.searchLabel')}
          placeholder={t('infoPage.searchPlaceholder')}
          className='h-11 w-full rounded-md border bg-background pr-11 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring'
        />
        {query !== '' && (
          <button
            type='button'
            onClick={() => onQueryChange('')}
            aria-label={t('infoPage.clearSearch')}
            className='absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            <X className='size-4' aria-hidden />
          </button>
        )}
      </div>

      <div
        role='group'
        aria-label={t('infoPage.kindFilter')}
        className='flex flex-wrap gap-1.5'
      >
        <FilterPill
          active={kind === null}
          label={t('infoPage.kindAll')}
          count={counts.all}
          onClick={() => onKindChange(null)}
        />
        {INFO_KINDS.filter((entry) => counts[entry] > 0).map((entry) => (
          <FilterPill
            key={entry}
            active={kind === entry}
            label={t(infoKindLabelKey[entry])}
            count={counts[entry]}
            onClick={() => onKindChange(entry)}
          />
        ))}
      </div>
    </div>
  )
}

function FilterPill({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean
  label: string
  count: number
  onClick: () => void
}) {
  return (
    <button
      type='button'
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        active
          ? 'border-foreground bg-foreground text-background'
          : 'bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground'
      )}
    >
      {label}
      <span className='tabular-nums opacity-70'>{count}</span>
    </button>
  )
}

/** Daftar baris; urutan sudah dari server dan hasil saringan halaman. */
export function InfoList({
  items,
  totalCount,
  kind,
  query,
  activeId,
  search,
  counts,
  onKindChange,
  onQueryChange,
  onReset,
}: {
  /** Baris yang lolos saringan, urutan server. */
  items: InfoItem[]
  /** Jumlah seluruh item sebelum disaring — pembeda "papan kosong" vs "saringan kosong". */
  totalCount: number
  kind: InfoKind | null
  query: string
  activeId?: string
  search: InfoSearch
  counts: Record<InfoKind | 'all', number>
  onKindChange: (kind: InfoKind | null) => void
  onQueryChange: (q: string) => void
  onReset: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const isDesktop = useIsDesktop()
  const intlLocale = localeToIntl(locale)

  return (
    <div className='space-y-4'>
      <InfoFilters
        counts={counts}
        kind={kind}
        query={query}
        onKindChange={onKindChange}
        onQueryChange={onQueryChange}
      />

      {totalCount === 0 ? (
        <p className='py-6 text-sm text-muted-foreground'>{t('infoPage.empty')}</p>
      ) : items.length === 0 ? (
        <div className='space-y-3 py-6'>
          <p className='text-sm text-muted-foreground'>
            {t('infoPage.emptyFilter')}
          </p>
          <Button variant='outline' size='sm' onClick={onReset}>
            {t('infoPage.resetFilter')}
          </Button>
        </div>
      ) : (
        <ul aria-label={t('infoPage.listLabel')} className='space-y-1'>
          {items.map((item) => {
            const Icon = infoKindIcon[item.kind]
            const unread = isInfoUnread(item)
            const rail = dateRail(item.publishedAt, intlLocale)
            const active = item.id === activeId

            return (
              <li key={item.id}>
                <Link
                  to='/info/$itemId'
                  params={{ itemId: item.id }}
                  search={search}
                  replace={isDesktop}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-start gap-3 rounded-md border-s-2 border-transparent px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    active
                      ? 'border-s-primary bg-muted'
                      : 'hover:bg-muted/60'
                  )}
                >
                  <span
                    className='w-9 shrink-0 pt-0.5 text-center'
                    aria-hidden
                  >
                    <span className='block text-base leading-tight font-semibold tabular-nums'>
                      {rail?.day ?? '—'}
                    </span>
                    <span className='block text-[10px] tracking-wide text-muted-foreground uppercase'>
                      {rail?.month ?? ''}
                    </span>
                  </span>

                  <span className='min-w-0 flex-1 space-y-1'>
                    <span className='flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-muted-foreground'>
                      <Icon className='size-3.5' aria-hidden />
                      <span>{t(infoKindLabelKey[item.kind])}</span>
                      {item.isPinned && (
                        <span
                          className='inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400'
                          title={t('infoPage.pinned')}
                        >
                          <Pin className='size-3' aria-hidden />
                          <span className='sr-only'>{t('infoPage.pinned')}</span>
                        </span>
                      )}
                      {unread && <NewTag />}
                    </span>
                    <span className='block text-sm leading-snug font-medium break-words'>
                      {item.title}
                    </span>
                    {item.body && (
                      <span className='line-clamp-1 block text-xs text-muted-foreground'>
                        {item.body}
                      </span>
                    )}
                  </span>

                  <ChevronRight
                    className='mt-1 size-4 shrink-0 text-muted-foreground'
                    aria-hidden
                  />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function NewTag() {
  const t = useT()
  return (
    <span
      data-testid='info-new'
      className='inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-100 px-1.5 py-px text-[10px] font-semibold tracking-wide text-sky-800 uppercase dark:bg-sky-500/15 dark:text-sky-300'
    >
      {t('infoPage.newBadge')}
    </span>
  )
}
