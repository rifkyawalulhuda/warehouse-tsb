import { useT } from '@/lib/i18n'
import {
  LABEL_BACKGROUND,
  TEXT_FONT_SIZE,
  ZONE_LABEL_KEY,
  zonePalette,
  type MapAnnotation,
  type MapLabel,
  type MapZone,
} from '@/lib/map-annotations'

/**
 * Satu-satunya renderer anotasi denah.
 *
 * Dipakai oleh denah Admin, denah Customer, dan denah di tiket supir — sesuai
 * keputusan bahwa ketiganya harus menampilkan gambar yang sama persis. Kalau
 * tiap layar menggambar sendiri, satu layar akan menampilkan zona dan layar
 * lain tidak, dan tidak ada yang menyadarinya sampai supir berdiri di gudang
 * yang salah.
 *
 * Wadah induk WAJIB memakai `container-type: inline-size` supaya ukuran teks
 * berbasis `cqw` mengikuti lebar denah, bukan lebar jendela.
 *
 * Seluruh lapisan ini `pointer-events-none`: anotasi adalah keterangan, bukan
 * sasaran klik. Penanda dock dirender sebagai saudara, bukan anak, karena
 * `pointer-events: none` pada induk tidak bisa dilawan anak yang ingin
 * diklik — ia harus berada di luar lapisan ini.
 */
export function MapScene({ annotations }: { annotations: MapAnnotation[] }) {
  if (annotations.length === 0) return null

  return (
    <div data-map-scene className='pointer-events-none absolute inset-0'>
      {annotations.map((annotation) =>
        annotation.type === 'zone' ? (
          <ZoneShape key={annotation.id} zone={annotation} />
        ) : (
          <TextLabel key={annotation.id} label={annotation} />
        )
      )}
    </div>
  )
}

/**
 * Zona digambar sebagai kotak berbingkai dengan isi transparan.
 *
 * Isi sengaja tidak pekat: zona menutupi foto, dan foto itulah yang memberi
 * tahu di mana rak, tiang, dan pintu. Kotak pekat akan menyembunyikan alasan
 * Admin menggambar zona sejak awal.
 *
 * `role='img'` + `aria-label` karena pembaca layar tidak melihat posisi maupun
 * warna; tanpa itu zona hanya deretan div kosong.
 */
function ZoneShape({ zone }: { zone: MapZone }) {
  const t = useT()
  const colors = zonePalette(zone)

  return (
    <div
      data-map-zone={zone.kind}
      role='img'
      aria-label={t(ZONE_LABEL_KEY[zone.kind])}
      className='absolute rounded-sm'
      style={{
        left: `${zone.x * 100}%`,
        top: `${zone.y * 100}%`,
        width: `${zone.w * 100}%`,
        height: `${zone.h * 100}%`,
        border: `2px solid ${colors.stroke}`,
        backgroundColor: colors.fill,
      }}
    />
  )
}

function TextLabel({ label }: { label: MapLabel }) {
  return (
    <span
      data-map-label
      className='absolute max-w-[60%] -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-center leading-tight font-semibold text-white'
      style={{
        left: `${label.x * 100}%`,
        top: `${label.y * 100}%`,
        fontSize: TEXT_FONT_SIZE[label.size],
        backgroundColor: LABEL_BACKGROUND,
      }}
    >
      {label.text}
    </span>
  )
}
