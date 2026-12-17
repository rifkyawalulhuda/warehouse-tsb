/**
 * Kolom bacaan Papan Informasi.
 *
 * Satu artikel yang sedang dipilih. Penandaan baca terjadi di sini — setelah
 * judul benar-benar tergulir ke dalam layar, bukan saat artikel dipasang.
 * Artikel yang dipilih lewat penyaring tetap tampil walau penyaring itu
 * menyembunyikannya dari daftar: halaman memilih item dari papan penuh,
 * bukan dari hasil saringan.
 */
import { useEffect, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, ChevronRight, CornerDownRight, Pin } from 'lucide-react'
import type { InfoItem, InfoStep } from '@/lib/api/types'
import { formatDate } from '@/lib/format'
import { useT } from '@/lib/i18n'
import {
  infoKindIcon,
  infoKindLabelKey,
  isInfoUnread,
} from '@/features/info-board/shared'
import { NewTag } from '@/features/info-board/customer/components/list'
import type { InfoSearch } from '@/features/info-board/customer/lib'
import { useMarkInfoRead } from '@/features/info-board/customer/use-mark-read'

export function InfoReader({
  item,
  nextItem,
  search,
}: {
  item: InfoItem
  nextItem?: InfoItem
  search: InfoSearch
}) {
  const t = useT()
  const markRead = useMarkInfoRead()
  const articleRef = useRef<HTMLElement | null>(null)
  const requested = useRef(false)

  const Icon = infoKindIcon[item.kind]
  const unread = isInfoUnread(item)

  useEffect(() => {
    if (!unread || requested.current) return
    const node = articleRef.current
    if (!node) return

    let done = false
    let frame = 0

    const check = () => {
      frame = 0
      if (done || requested.current) return
      const rect = node.getBoundingClientRect()
      const viewport = window.innerHeight
      // Item pendek: seluruhnya harus terlihat, bukan sekadar 50% yang berarti
      // separuh judul. Item tinggi: separuh atau selayar, mana yang lebih kecil.
      const required = Math.min(
        rect.height,
        viewport,
        Math.max(360, rect.height * 0.5)
      )
      const shown = Math.min(rect.bottom, viewport) - Math.max(rect.top, 0)
      if (required <= 0 || shown < required) return
      done = true
      requested.current = true
      cleanup()
      void markRead(item.id)
    }

    const schedule = () => {
      if (frame || done) return
      frame = requestAnimationFrame(check)
    }

    const observer = new ResizeObserver(schedule)
    observer.observe(node)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    // Satu pemeriksaan setelah tata letak tenang: IntersectionObserver
    // memanggil callback pertamanya sebelum gambar dan font selesai dimuat.
    schedule()

    function cleanup() {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }

    return cleanup
  }, [item.id, unread, markRead])

  const metaParts: string[] = [
    item.expiresAt
      ? t('infoPage.validUntil', { date: formatDate(item.expiresAt) })
      : t('infoPage.publishedOn', { date: formatDate(item.publishedAt) }),
    item.warehouseName ?? t('infoPage.allWarehouses'),
  ]

  return (
    <div>
      <Link
        to='/info'
        search={search}
        replace
        className='mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden'
      >
        <ArrowLeft className='size-4' aria-hidden />
        {t('infoPage.back')}
      </Link>

      <article
        ref={articleRef}
        aria-labelledby={`info-${item.id}-title`}
        className='rounded-lg border bg-card'
      >
        <header className='px-5 pt-5 pb-4 sm:px-7 sm:pt-7'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground'>
              <Icon className='size-3.5' aria-hidden />
              {t(infoKindLabelKey[item.kind])}
            </span>
            {item.isPinned && (
              <span className='inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'>
                <Pin className='size-3' aria-hidden />
                {t('infoPage.pinned')}
              </span>
            )}
            {unread && <NewTag />}
          </div>

          {/*
            Satu-satunya h1 di rute ini. Di layar sempit judulnya sudah tampil
            di bilah atas (lewat `useSetPageTitle`), jadi disembunyikan secara
            visual tanpa dilepas dari dokumen — sama seperti `PageHeader`.
          */}
          <h1
            id={`info-${item.id}-title`}
            className='mt-3 text-xl leading-tight font-semibold tracking-tight max-lg:sr-only sm:text-2xl'
          >
            {item.title}
          </h1>

          <p className='mt-3 text-xs text-muted-foreground'>
            {metaParts.join(' · ')}
          </p>

          {/* Garis ganda: batas kepala artikel, seperti kepala surat edaran. */}
          <div className='mt-4 space-y-[2px]' aria-hidden>
            <div className='border-t border-border' />
            <div className='border-t border-border' />
          </div>
        </header>

        <div className='space-y-4 px-5 pb-5 sm:px-7 sm:pb-7'>
          {item.body && (
            <p className='text-sm leading-relaxed whitespace-pre-line text-foreground/90'>
              {item.body}
            </p>
          )}

          {item.steps.length > 0 && (
            <ol className='space-y-5'>
              {item.steps.map((step, index) => (
                <StepBlock
                  key={step.id}
                  step={step}
                  number={index + 1}
                />
              ))}
            </ol>
          )}
        </div>

        {nextItem && (
          <footer className='border-t px-5 py-3 sm:px-7'>
            <Link
              to='/info/$itemId'
              params={{ itemId: nextItem.id }}
              search={search}
              className='group flex min-h-11 items-center justify-between gap-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <span className='min-w-0'>
                <span className='block text-xs text-muted-foreground'>
                  {t('infoPage.next')}
                </span>
                <span className='block truncate font-medium'>
                  {nextItem.title}
                </span>
              </span>
              <ChevronRight
                className='size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5'
                aria-hidden
              />
            </Link>
          </footer>
        )}
      </article>
    </div>
  )
}

function StepBlock({
  step,
  number,
}: {
  step: InfoStep
  number: number
}) {
  const t = useT()

  return (
    <li className='flex gap-3'>
      <span
        className='flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums'
        aria-hidden
      >
        {number}
      </span>
      <div className='min-w-0 flex-1 space-y-2'>
        {step.title && (
          <h3 className='text-sm font-semibold'>{step.title}</h3>
        )}
        {step.body && (
          <p className='text-sm leading-relaxed whitespace-pre-line text-foreground/90'>
            {step.body}
          </p>
        )}
        {step.imageUrl && (
          <img
            src={step.imageUrl}
            alt={step.title ?? ''}
            loading='lazy'
            className='w-full rounded-md border'
          />
        )}
        {step.videoUrl && (
          <a
            href={step.videoUrl}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            <CornerDownRight className='size-4' aria-hidden />
            {t('infoPage.video')}
            {step.title ? ` — ${step.title}` : ''}
          </a>
        )}
      </div>
    </li>
  )
}
