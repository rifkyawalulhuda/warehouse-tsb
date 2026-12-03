/**
 * Sheet baca papan informasi.
 *
 * Satu sheet memuat SELURUH item (judul jenis, jam operasional, isi, langkah
 * panduan), bukan satu item per sheet: "Lihat semua" membuka daftar lengkap
 * dan pengumuman baru dipindah ke atas kelompoknya. Dengan begitu customer
 * bisa menggulir dari pengumuman teratas ke panduan terakhir tanpa membuka
 * dan menutup sheet berulang kali â€” dan itu juga alasan penandaan baca
 * memakai pengamat gulir, bukan "sheet dibuka".
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Clock, Play, SquareArrowOutUpRight } from 'lucide-react'
import { markInfoRead } from '@/lib/api/endpoints'
import type { InfoBoard, InfoItem, InfoStep } from '@/lib/api/types'
import { formatDateShort } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { infoKindLabelKey, isInfoUnread } from '@/features/info-board/shared'
import { sortInfoItems } from './info-card'

export function InfoSheet({
  open,
  board,
  initialId,
  onOpenChange,
}: {
  open: boolean
  board: InfoBoard
  /** Item yang diketuk di kartu; `null` = seluruh daftar dari "Lihat semua". */
  initialId: string | null
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const scrollRef = useRef<HTMLDivElement>(null)

  // Urutan dibekukan saat sheet dibuka. Menandai baca mengubah `read` di
  // cache; tanpa bekukan ini item yang baru dibaca melompat ke bawah
  // kelompoknya, teks bergeser di bawah mata, dan item yang naik ke layar
  // ikut tertandai.
  const initialItems = useRef(board.items).current
  const items = useMemo(() => sortInfoItems(initialItems), [initialItems])

  /**
   * Item yang diketuk dari kartu digulir ke puncak daftar lebih dulu.
   *
   * Tanpa langkah ini, `content-visibility: auto` membuat item yang jauh di
   * bawah tidak punya tinggi sungguhan; menggulir dengan `scrollIntoView`
   * berhenti di perkiraan yang salah dan itemnya tidak pernah terlihat.
   * Item itu dilukis penuh sampai gulirannya selesai (`itemClass`), jadi
   * posisinya tepat; setelah itu potongan diaktifkan kembali.
   */
  const initialRef = useRef<HTMLDivElement>(null)
  const [initialReady, setInitialReady] = useState(!initialId)
  useLayoutEffect(() => {
    if (!initialId) return
    const root = scrollRef.current
    const target = initialRef.current
    if (!root || !target) return
    root.style.overflowAnchor = 'none'
    root.scrollTop =
      target.getBoundingClientRect().top -
      root.getBoundingClientRect().top +
      root.scrollTop
    setInitialReady(true)
    // Gulir setelah item yang diketuk dilukis penuh dan tinggi daftar stabil;
    // menggulir di layout effect yang sama membuat Chromium memilih jangkar
    // `overflow-anchor` lain dan mengembalikan posisi ke atas.
    const frame = requestAnimationFrame(() => {
      root.style.overflowAnchor = ''
    })
    return () => {
      cancelAnimationFrame(frame)
      root.style.overflowAnchor = ''
    }
  }, [initialId])

  /**
   * Id yang penandaan bacanya sudah dikirim sesi ini. `Set` bertahan lintas
   * pembukaan sheet: menutup lalu membuka lagi tidak boleh mengirim ulang,
   * dan `read` optimistis di cache yang dikembalikan saat gagal pun tidak
   * memicu percobaan tanpa akhir.
   */
  const requested = useRef(new Set<string>())
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set())

  const markRead = useCallback(
    async (id: string) => {
      if (requested.current.has(id)) return
      requested.current.add(id)
      setPending((current) => new Set(current).add(id))

      // Titik hilang seketika; POST menyusul.
      queryClient.setQueryData<InfoBoard>(['info'], (current) =>
        current && {
          ...current,
          items: current.items.map((item) =>
            item.id === id ? { ...item, read: true } : item
          ),
        }
      )

      try {
        await markInfoRead(id)
      } catch {
        // Gagal = titik "BARU" kembali. Cache perlu disegarkan karena
        // pembacaan optimistis tadi menulis `read: true` tanpa server.
        await queryClient.invalidateQueries({ queryKey: ['info'] })
      } finally {
        setPending((current) => {
          const next = new Set(current)
          next.delete(id)
          return next
        })
      }
    },
    [queryClient]
  )

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        className='w-full gap-0 overflow-hidden p-0 sm:max-w-md'
        style={{ maxHeight: '100dvh' }}
        aria-describedby='info-sheet-description'
        onOpenAutoFocus={(event) => {
          // Fokus ke daftar, bukan tombol tutup: pembaca layar mulai dari isi
          // papan, dan pengguna keyboard bisa langsung menggulir dengan panah.
          event.preventDefault()
          scrollRef.current?.focus({ preventScroll: true })
        }}
      >
        <SheetHeader className='border-b p-4 pe-12'>
          <SheetTitle>{t('infoBoard.title')}</SheetTitle>
          <SheetDescription id='info-sheet-description'>
            {t('customerDashboard.info.sheetDescription')}
          </SheetDescription>
          <p className='flex items-center gap-1.5 pt-1 text-xs text-muted-foreground'>
            <Clock className='size-3.5' aria-hidden />
            {t('customerDashboard.info.hours', {
              open: board.operatingHours.open,
              close: board.operatingHours.close,
            })}
          </p>
        </SheetHeader>

        <div
          ref={scrollRef}
          tabIndex={-1}
          className='min-h-0 flex-1 overflow-y-auto overscroll-contain focus:outline-none'
        >
          <ul className='divide-y divide-border'>
            {items.map((item) => {
              const initial = initialId === item.id
              return (
                <li key={item.id} style={itemClass(initial, initialReady)}>
                  <div ref={initial ? initialRef : undefined}>
                    <InfoSection
                      item={item}
                      pending={pending.has(item.id)}
                      onVisible={markRead}
                      scrollRootRef={scrollRef}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * Satu item dan pengamat visibilitasnya.
 *
 * Penandaan baca dipasang di sini, bukan di sheet, karena yang diukur adalah
 * bagian item itu sendiri. Root pengamat adalah kontainer gulir sheet, jadi
 * item di bawah layar tidak pernah dinyatakan terlihat walau sheetnya terbuka
 * â€” kesalahan yang akan menandai seluruh papan sudah dibaca begitu satu
 * pengumuman diketuk.
 *
 * Threshold diambil dari tinggi root, bukan angka tetap: pada sheet ponsel
 * pendek, satu pengumuman bisa lebih tinggi daripada layar dan `ratio` tidak
 * pernah mencapai 0,5 walau sudah dibaca dari atas ke bawah. Yang dihitung
 * adalah bagian yang benar-benar terlihat, dengan batas setinggi root (dan
 * tidak lebih pendek dari 360px, supaya pengumuman pendek tidak butuh gulir
 * hanya untuk dianggap dibaca).
 */
const READ_RATIO = 0.5
const MIN_READ_HEIGHT = 360

/**
 * Gaya satu `<li>`.
 *
 * `content-visibility: auto` memotong lukisan item jauh di bawah lipatan
 * (garis tepi masih tergambar, isinya tidak) dan menghemat kerja gambar
 * papan yang panjang. Tinggi elemen yang terpotong menjadi perkiraan dari
 * tinggi isi terakhirnya, jadi `contain-intrinsic-size` dipasang supaya
 * perkiraan itu masuk akal dan tidak melompat-lompat saat digulir.
 *
 * Item yang diketuk dari kartu dikecualikan dari potongan itu sampai
 * gulirannya selesai (lihat `initialReady` di `InfoSheet`).
 */
function itemClass(initial: boolean, ready: boolean) {
  return {
    contentVisibility: initial && !ready ? 'visible' : 'auto',
    containIntrinsicSize: 'auto 240px',
  } as const
}

function InfoSection({
  item,
  pending,
  onVisible,
  scrollRootRef,
}: {
  item: InfoItem
  pending: boolean
  onVisible: (id: string) => void
  scrollRootRef: RefObject<HTMLDivElement | null>
}) {
  const t = useT()
  const sectionRef = useRef<HTMLElement>(null)

  const unread = isInfoUnread(item) && !pending

  useEffect(() => {
    const node = sectionRef.current
    const root = scrollRootRef.current
    if (!unread || !node || !root) return

    let frame = 0
    let done = false

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)

    const cleanup = () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      resizeObserver?.disconnect()
    }

    // Geometri dihitung sendiri terhadap kontainer gulir, bukan lewat
    // IntersectionObserver: callback pertama pengamat datang sebelum tata
    // letak sheet stabil, dan di jendela pendek semuanya sempat dilaporkan
    // terlihat — papan akan tertandai terbaca seluruhnya tanpa digulir.
    const check = () => {
      if (done) return
      const rect = node.getBoundingClientRect()
      const rootRect = root.getBoundingClientRect()
      // Tidak pernah menuntut lebih dari tinggi item itu sendiri: pengumuman
      // pendek yang seluruhnya terlihat memang sudah dibaca.
      const required = Math.min(
        rect.height,
        rootRect.height,
        Math.max(MIN_READ_HEIGHT, rect.height * READ_RATIO)
      )
      const shown =
        Math.min(rect.bottom, rootRect.bottom) -
        Math.max(rect.top, rootRect.top)
      if (required <= 0 || shown < required) return
      done = true
      cleanup()
      onVisible(item.id)
    }

    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    }

    resizeObserver?.observe(root)
    resizeObserver?.observe(node)
    root.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()

    return cleanup
  }, [unread, item.id, onVisible, scrollRootRef])

  return (
    <article
      ref={sectionRef}
      className='scroll-mt-0 p-4'
      aria-labelledby={`info-${item.id}-title`}
    >
      <div className='mb-1.5 flex flex-wrap items-center gap-2'>
        <Badge variant='outline'>{t(infoKindLabelKey[item.kind])}</Badge>
        {unread && (
          <span
            data-testid='info-new'
            className='inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300'
          >
            <span
              className='size-2 rounded-full bg-sky-500 dark:bg-sky-400'
              aria-hidden
            />
            {t('customerDashboard.info.new')}
          </span>
        )}
      </div>

      <h3
        id={`info-${item.id}-title`}
        className='text-base font-semibold leading-snug'
      >
        {item.title}
      </h3>

      <div className='mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground'>
        {item.expiresAt ? (
          <span>
            {t('customerDashboard.info.validUntil', {
              date: formatDateShort(item.expiresAt),
            })}
          </span>
        ) : (
          <span>
            {t('customerDashboard.info.published', {
              date: formatDateShort(item.publishedAt),
            })}
          </span>
        )}
        {item.warehouseName && <span>{item.warehouseName}</span>}
      </div>

      {item.body && (
        <p className='mt-3 text-sm whitespace-pre-line text-foreground/90'>
          {item.body}
        </p>
      )}

      {item.steps.length > 0 && (
        <ol className='mt-4 space-y-4'>
          {item.steps.map((step, index) => (
            <Step key={step.id} step={step} number={index + 1} />
          ))}
        </ol>
      )}
    </article>
  )
}

/**
 * Satu langkah panduan.
 *
 * Gambar dimuat dengan `loading="lazy"` dan diberi `aspectRatio` dari
 * `width`/`height` 4:3, sehingga ruangnya sudah dipesan sebelum berkas tiba
 * â€” tanpa itu, setiap gambar yang selesai dimuat menggeser teks di bawahnya.
 *
 * Video tidak disematkan: URL-nya dari Admin, dan iframe dari sumber bebas
 * berarti menjalankan skrip pihak ketiga di dalam sesi customer. Tautan
 * dibuka di tab baru, tanpa `window.opener`.
 */
function Step({ step, number }: { step: InfoStep; number: number }) {
  const t = useT()
  const heading = step.title?.trim()
  const body = step.body?.trim()

  return (
    <li className='flex gap-3'>
      <span
        // Nomor untuk mata; pembaca layar membaca kalimat "Langkah N" di
        // bawah, jadi angka telanjang tidak dibacakan dua kali.
        className='mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums'
        aria-hidden
      >
        {number}
      </span>
      <div className='min-w-0 flex-1 space-y-2'>
        <p className='sr-only'>
          {t('customerDashboard.info.stepNumber', { number })}
        </p>
        {heading && <p className='text-sm font-medium'>{heading}</p>}
        {body && (
          <p className='text-sm whitespace-pre-line text-foreground/90'>
            {body}
          </p>
        )}
        {step.imageUrl && (
          <img
            src={step.imageUrl}
            alt={heading ?? t('customerDashboard.info.stepNumber', { number })}
            width={800}
            height={600}
            loading='lazy'
            decoding='async'
            className={cn(
              'w-full rounded-md border object-cover',
              'bg-muted'
            )}
            style={{ aspectRatio: '4 / 3' }}
          />
        )}
        {step.videoUrl && (
          <a
            href={step.videoUrl}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300'
          >
            <Play className='size-3.5' aria-hidden />
            {t('customerDashboard.info.watchVideo')}
            <SquareArrowOutUpRight className='size-3' aria-hidden />
          </a>
        )}
      </div>
    </li>
  )
}

