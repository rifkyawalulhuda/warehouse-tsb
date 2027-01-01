import { useT } from '@/lib/i18n'
import {
  LABEL_BACKGROUND,
  ZONE_LABEL_KEY,
  zonePalette,
  type MapAnnotation,
  type MapLabel,
  type MapZone,
} from '@/lib/map-annotations'
import { labelStyle } from '@/lib/map-text'

/**
 * Satu-satunya renderer anotasi denah.
 *
 * Dipakai oleh denah Admin, denah Customer, dan denah di tiket supir — sesuai
 * keputusan bahwa ketiganya harus menampilkan gambar yang sama persis. Kalau
 * tiap layar menggambar sendiri, satu layar akan menampilkan zona dan layar
 * lain tidak, dan tidak ada yang menyadarinya sampai supir berdiri di gudang
 * yang salah.
 *
 * Wadah ini SENGAJA menjadi container query sendiri (`container-type:
 * inline-size`), bukan mengandalkan induknya. Ukuran teks memakai `cqw`, dan
 * `cqw` tanpa container terdekat jatuh ke ukuran VIEWPORT — bukan ke lebar
 * denah. Akibatnya label tidak menyusut saat denah sempit dan tidak membesar
 * saat denah lebar, persis kebalikan dari yang dimaksud. Itu pernah terjadi
 * di editor Admin: dua layar lain punya class container, editor tidak.
 * Karena `container-type: inline-size` juga menetapkan layout containment,
 * lapisan ini menjadi containing block bagi anak-anaknya yang absolute —
 * tidak masalah, karena ia sendiri `absolute inset-0` tepat di atas gambar.
 *
 * Seluruh lapisan ini `pointer-events-none`: anotasi adalah keterangan, bukan
 * sasaran klik. Penanda dock dirender sebagai saudara, bukan anak, karena
 * `pointer-events: none` pada induk tidak bisa dilawan anak yang ingin
 * diklik — ia harus berada di luar lapisan ini.
 */
export function MapScene({ annotations }: { annotations: MapAnnotation[] }) {
  // Elemen yang disembunyikan Admin tidak digambar di permukaan mana pun —
  // termasuk tiket supir dan Denah Langsung. Menyembunyikan di editor saja akan
  // membuat Admin melihat denah yang berbeda dari yang dilihat supir.
  const visible = annotations.filter((annotation) => annotation.hidden !== true)
  if (visible.length === 0) return null

  return (
    <div
      data-map-scene
      className='pointer-events-none absolute inset-0'
      style={{ containerType: 'inline-size' }}
    >
      {visible.map((annotation) =>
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
        fontSize: labelStyle(label),
        backgroundColor: LABEL_BACKGROUND,
      }}
    >
      {label.text}
    </span>
  )
}
