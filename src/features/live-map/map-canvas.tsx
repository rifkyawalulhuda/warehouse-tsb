import { type ReactNode, useState } from 'react'
import { MapPin } from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { MapAnnotation } from '@/lib/map-annotations'
import { pinFontSize } from '@/lib/map-pin'
import { cn } from '@/lib/utils'
import { MapScene } from './map-scene'

/**
 * Kanvas denah yang dipakai bersama halaman Admin dan Customer.
 *
 * Hanya mengurus penempatan: gambar sebagai latar, penanda diletakkan dengan
 * koordinat ternormalisasi 0..1 terhadap ukuran gambar. Rasio gambar tidak
 * dipaksakan — mengunci tinggi akan memotong denah yang bentuknya lain, dan
 * memaksa `object-fit: contain` akan membuat koordinat tidak lagi sejajar
 * dengan gambar.
 *
 * Tiga hal dijaga di sini karena ketiganya pernah salah:
 *
 * 1. Wadah memakai `aspect-ratio` cadangan sampai gambar benar-benar dimuat.
 *    Tanpa itu wadahnya setinggi 0 px, semua penanda berposisi `top: x%` dari
 *    nol, dan seluruh peta tampak menumpuk di sudut kiri atas selama gambar
 *    diunduh.
 * 2. Penanda baru dirender setelah gambar siap, dan status siap itu DIRESET
 *    setiap kali `imageUrl` berubah. Tanpa reset, berpindah gudang
 *    menggambar penanda gudang lama di atas denah baru yang belum termuat.
 * 3. Gambar yang gagal dimuat TIDAK dianggap siap. Kalau `onError` disamakan
 *    dengan `onLoad`, wadah kembali setinggi nol dan penanda menumpuk di sudut
 *    — bug yang sama, lewat jalur lain.
 */
export function MapCanvas({
  imageUrl,
  alt,
  annotations = [],
  children,
}: {
  imageUrl: string
  alt: string
  annotations?: MapAnnotation[]
  children: ReactNode
}) {
  const t = useT()
  // Status disimpan BERSAMA url gambar yang menghasilkannya. Kalau url berganti,
  // status lama otomatis tidak berlaku — tanpa `useEffect` yang memanggil
  // setState, dan tanpa satu render dengan penanda gudang lama di atas denah
  // baru.
  const [loaded, setLoaded] = useState<{
    url: string
    phase: 'ready' | 'error'
  } | null>(null)
  const phase = loaded?.url === imageUrl ? loaded.phase : ('loading' as const)

  return (
    <div
      data-map-frame
      className='[container-type:inline-size] relative w-full overflow-hidden rounded-lg border bg-muted'
      // 4:3 adalah bentuk denah gudang yang paling umum; hanya dipakai sampai
      // gambar asli memberi rasio sebenarnya.
      style={{ aspectRatio: phase === 'ready' ? undefined : '4 / 3' }}
    >
      <img
        key={imageUrl}
        src={imageUrl}
        alt={alt}
        className={cn(
          'block w-full select-none',
          phase === 'error' && 'invisible'
        )}
        draggable={false}
        onLoad={() => setLoaded({ url: imageUrl, phase: 'ready' })}
        onError={() => setLoaded({ url: imageUrl, phase: 'error' })}
      />
      {phase === 'error' && (
        <div
          data-map-error
          role='alert'
          className='absolute inset-0 flex flex-col items-center justify-center gap-1 px-6 text-center'
        >
          <MapPin className='size-6 text-muted-foreground' aria-hidden />
          <p className='text-sm font-medium'>{t('map.imageFailedTitle')}</p>
          <p className='max-w-sm text-xs text-muted-foreground'>
            {t('map.imageFailedBody')}
          </p>
        </div>
      )}
      {phase === 'ready' && (
        <>
          <MapScene annotations={annotations} />
          {children}
        </>
      )}
    </div>
  )
}

/** Nada visual satu penanda; dipetakan ke kelas, bukan hex langsung. */
const markerTone = {
  available: 'bg-background text-foreground ring-1 ring-border',
  occupied: 'bg-primary text-primary-foreground ring-2 ring-background',
  maintenance: 'bg-muted text-muted-foreground ring-1 ring-border',
  mine: 'bg-primary text-primary-foreground ring-4 ring-primary/30',
} as const

/**
 * Penanda satu dock di atas denah.
 *
 * Area sentuh 44×44 px meski titik visualnya kecil: peta dipakai di layar
 * sentuh gudang, dan penanda seukuran teks saja akan salah tekan. Ukuran visual
 * dijaga kecil supaya penanda berdekatan tidak saling menutupi.
 *
 * `aria-label` memuat kode dock DAN keadaannya, karena pembaca layar tidak
 * melihat warna maupun posisi.
 */
export function MapMarker({
  x,
  y,
  label,
  ariaLabel,
  tone,
  onClick,
  pressed,
  testId,
  pinScale = 100,
}: {
  x: number
  y: number
  label: string
  ariaLabel: string
  tone: keyof typeof markerTone
  onClick?: () => void
  pressed?: boolean
  testId?: string
  /** Ukuran pin dari pengaturan gudang; 100 = ukuran dasar. */
  pinScale?: number
}) {
  const className = cn(
    'absolute flex min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full',
    'transition-transform duration-150 motion-reduce:transition-none',
    onClick &&
      'cursor-pointer hover:z-20 focus-visible:z-20 focus-visible:outline-none',
    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    pressed && 'z-20 scale-110'
  )
  const style = { left: `${x * 100}%`, top: `${y * 100}%` }
  // Area sentuh tetap 44px; yang berubah hanya ukuran huruf di dalamnya.
  // Sasaran ketuk ditentukan ukuran jari, bukan ukuran gambar.
  const pill = cn(
    'rounded-full px-1.5 py-0.5 leading-tight font-semibold whitespace-nowrap shadow-sm',
    markerTone[tone],
    // Sorotan seleksi memakai outline, BUKAN ring: warna ring sudah dipakai
    // status (mis. `ring-4 ring-primary/30` untuk pin milik sendiri). Dua
    // kelas ring-color yang bertabrakan tidak bisa diprediksi pemenangnya —
    // urutan CSS, bukan urutan kelas — jadi pin `mine` yang dipilih bisa
    // tampak tidak terpilih sama sekali. Outline tidak bertabrakan dengan itu.
    pressed && 'outline outline-2 outline-offset-2 outline-primary'
  )
  const pillStyle = { fontSize: pinFontSize(pinScale) }

  if (!onClick) {
    return (
      <span
        className={className}
        style={style}
        role='img'
        aria-label={ariaLabel}
        data-testid={testId}
      >
        <span className={pill} style={pillStyle}>
          {label}
        </span>
      </span>
    )
  }

  return (
    <button
      type='button'
      className={className}
      style={style}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      data-selected={pressed ? 'true' : 'false'}
      onClick={onClick}
    >
      <span className={pill} style={pillStyle}>
        {label}
      </span>
    </button>
  )
}

export type LegendItem = {
  tone: keyof typeof markerTone
  label: string
}

/**
 * Legenda selalu tampil, bukan tooltip: warna penanda tidak boleh jadi
 * satu-satunya cara membedakan keadaan.
 *
 * Daftar ini diberi nama aksesibel karena tanpa itu pembaca layar hanya
 * mengumumkan deretan kata tanpa konteks bahwa itu arti penanda di denah.
 */
export function MapLegend({ items }: { items: LegendItem[] }) {
  const t = useT()
  return (
    <ul
      aria-label={t('map.legendAria')}
      className='flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground'
    >
      {items.map((item) => (
        <li key={item.label} className='flex items-center gap-1.5'>
          <span
            aria-hidden
            className={cn('size-2.5 rounded-full', markerTone[item.tone])}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** Keadaan kosong yang jujur: tidak ada gambar, bukan kotak abu-abu kosong. */
export function MapEmpty({ title, body }: { title: string; body: string }) {
  const t = useT()
  return (
    <div className='flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center'>
      <MapPin className='size-8 text-muted-foreground' aria-hidden />
      <p className='text-sm font-medium'>{title}</p>
      <p className='max-w-sm text-sm text-muted-foreground'>{body}</p>
      <span className='sr-only'>{t('map.emptySr')}</span>
    </div>
  )
}
