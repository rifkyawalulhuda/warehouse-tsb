/**
 * Model editor anotasi denah: operasi murni, tanpa React dan tanpa DOM.
 *
 * Semua fungsi di sini menerima daftar anotasi dan mengembalikan daftar BARU.
 * Alasannya bukan kesucian gaya: editor memakai riwayat undo yang menyimpan
 * snapshot, jadi setiap perubahan harus berupa nilai baru — kalau satu operasi
 * mengubah array di tempat, snapshot lama ikut berubah dan undo menjadi bohong.
 */
import {
  MAX_ANNOTATIONS,
  MAX_LABEL_LENGTH,
  MIN_BOX,
  type MapAnnotation,
  type MapColor,
  type MapLabel,
  type MapZone,
  type TextSize,
  type ZoneKind,
} from '@/lib/map-annotations'
import { clampTextScale } from '@/lib/map-text'

/** Ukuran zona bawaan saat baru dibuat, dalam satuan ternormalisasi. */
export const DEFAULT_ZONE_SIZE = { w: 0.22, h: 0.16 }

let sequence = 0

/**
 * Id hanya perlu unik di dalam satu denah, bukan global. Penghitung lebih
 * disukai daripada `crypto.randomUUID()` karena editor juga berjalan di
 * lingkungan uji yang tidak selalu menyediakan Web Crypto, dan karena id acak
 * membuat snapshot undo sulit dibaca saat menelusuri kesalahan.
 */
export function nextAnnotationId(prefix: string): string {
  sequence += 1
  return `${prefix}-${Date.now().toString(36)}-${sequence}`
}

/** Dipakai tes agar id dapat diprediksi tanpa mengubah produksi. */
export function resetAnnotationIds() {
  sequence = 0
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/** Titik tengah gambar, supaya elemen baru langsung terlihat. */
export function addZone(
  annotations: MapAnnotation[],
  kind: ZoneKind,
  at?: { x: number; y: number }
): MapAnnotation[] {
  if (annotations.length >= MAX_ANNOTATIONS) return annotations
  // Titik klik menjadi pusat zona, bukan sudut kirinya: Admin menunjuk tempat
  // zona itu berada, jadi kotaknya harus tumbuh di sekeliling titik itu.
  const x =
    at === undefined
      ? (1 - DEFAULT_ZONE_SIZE.w) / 2
      : clamp(at.x - DEFAULT_ZONE_SIZE.w / 2, 0, 1 - DEFAULT_ZONE_SIZE.w)
  const y =
    at === undefined
      ? (1 - DEFAULT_ZONE_SIZE.h) / 2
      : clamp(at.y - DEFAULT_ZONE_SIZE.h / 2, 0, 1 - DEFAULT_ZONE_SIZE.h)
  const zone: MapZone = {
    type: 'zone',
    id: nextAnnotationId('zone'),
    kind,
    x,
    y,
    w: DEFAULT_ZONE_SIZE.w,
    h: DEFAULT_ZONE_SIZE.h,
  }
  return [...annotations, zone]
}

export function addLabel(
  annotations: MapAnnotation[],
  text: string,
  at?: { x: number; y: number }
): MapAnnotation[] {
  if (annotations.length >= MAX_ANNOTATIONS) return annotations
  const trimmed = text.trim().slice(0, MAX_LABEL_LENGTH)
  if (trimmed === '') return annotations
  const label: MapLabel = {
    type: 'text',
    id: nextAnnotationId('text'),
    x: at === undefined ? 0.5 : clamp(at.x, 0, 1),
    y: at === undefined ? 0.5 : clamp(at.y, 0, 1),
    text: trimmed,
    size: 'md',
  }
  return [...annotations, label]
}

export function removeAnnotation(
  annotations: MapAnnotation[],
  id: string
): MapAnnotation[] {
  return annotations.filter((annotation) => annotation.id !== id)
}

/**
 * Memindahkan elemen sejauh `dx`/`dy` ternormalisasi.
 *
 * Zona dijepit memakai ukurannya sendiri supaya seluruh kotak tetap di dalam
 * gambar; label cukup dijepit titik tengahnya. Tanpa jepitan, satu seretan
 * keluar tepi membuat elemen tidak bisa diambil lagi — dan karena tidak ada
 * daftar elemen di luar kanvas, satu-satunya jalan keluarnya adalah memuat
 * ulang halaman dan kehilangan seluruh pekerjaan.
 */
export function moveAnnotation(
  annotations: MapAnnotation[],
  id: string,
  dx: number,
  dy: number
): MapAnnotation[] {
  return annotations.map((annotation) => {
    if (annotation.id !== id) return annotation
    if (annotation.type === 'zone') {
      return {
        ...annotation,
        x: clamp(annotation.x + dx, 0, 1 - annotation.w),
        y: clamp(annotation.y + dy, 0, 1 - annotation.h),
      }
    }
    return {
      ...annotation,
      x: clamp(annotation.x + dx, 0, 1),
      y: clamp(annotation.y + dy, 0, 1),
    }
  })
}

/** Sudut yang bisa diseret; hanya berlaku untuk zona. */
export const RESIZE_HANDLES = ['nw', 'ne', 'sw', 'se'] as const
export type ResizeHandle = (typeof RESIZE_HANDLES)[number]

/**
 * Mengubah ukuran zona dari satu sudut, dengan sudut seberang tetap diam.
 *
 * Batas minimum `MIN_BOX` sama dengan validasi server: kotak yang lebih kecil
 * dari itu tidak bisa diklik lagi, sehingga zona menjadi tidak terlihat dan
 * tidak bisa dihapus lewat kanvas.
 */
export function resizeZone(
  annotations: MapAnnotation[],
  id: string,
  handle: ResizeHandle,
  dx: number,
  dy: number
): MapAnnotation[] {
  return annotations.map((annotation) => {
    if (annotation.id !== id || annotation.type !== 'zone') return annotation

    const right = annotation.x + annotation.w
    const bottom = annotation.y + annotation.h

    // Tiap cabang mengembalikan kotaknya sendiri, bukan menimpa variabel
    // bersama: variabel bersama selalu diinisialisasi lalu langsung ditimpa,
    // yang membuat pembaca mengira nilai awalnya dipakai padahal tidak.
    if (handle === 'se') {
      return {
        ...annotation,
        w: clamp(annotation.w + dx, MIN_BOX, 1 - annotation.x),
        h: clamp(annotation.h + dy, MIN_BOX, 1 - annotation.y),
      }
    }

    if (handle === 'ne') {
      const h = clamp(annotation.h - dy, MIN_BOX, bottom)
      return {
        ...annotation,
        w: clamp(annotation.w + dx, MIN_BOX, 1 - annotation.x),
        h,
        y: bottom - h,
      }
    }

    if (handle === 'sw') {
      const w = clamp(annotation.w - dx, MIN_BOX, right)
      return {
        ...annotation,
        w,
        h: clamp(annotation.h + dy, MIN_BOX, 1 - annotation.y),
        x: right - w,
      }
    }

    const w = clamp(annotation.w - dx, MIN_BOX, right)
    const h = clamp(annotation.h - dy, MIN_BOX, bottom)
    return { ...annotation, w, h, x: right - w, y: bottom - h }
  })
}

export function updateLabelText(
  annotations: MapAnnotation[],
  id: string,
  text: string
): MapAnnotation[] {
  const trimmed = text.trim().slice(0, MAX_LABEL_LENGTH)
  return annotations.map((annotation) => {
    if (annotation.id !== id || annotation.type !== 'text') return annotation
    // Teks kosong ditolak, bukan disimpan: label tanpa teks adalah kotak
    // gelap kosong di atas denah yang tidak bisa dipahami siapa pun.
    return { ...annotation, text: trimmed === '' ? annotation.text : trimmed }
  })
}

export function setLabelSize(
  annotations: MapAnnotation[],
  id: string,
  size: TextSize
): MapAnnotation[] {
  return annotations.map((annotation) =>
    annotation.id === id && annotation.type === 'text'
      ? { ...annotation, size }
      : annotation
  )
}

/**
 * Mengubah ukuran huruf label dalam persen.
 *
 * `size` (sm/md/lg) sengaja TIDAK ikut diubah: `size` hanya dipakai label lama
 * yang belum punya `scale`, dan menimpanya akan membuat `labelStyle` memilih
 * tabel lama alih-alih skala yang baru dipilih Admin.
 */
export function setLabelScale(
  annotations: MapAnnotation[],
  id: string,
  scale: number
): MapAnnotation[] {
  const next = clampTextScale(scale)
  return annotations.map((annotation) =>
    annotation.id === id && annotation.type === 'text'
      ? { ...annotation, scale: next }
      : annotation
  )
}

export function setZoneKind(
  annotations: MapAnnotation[],
  id: string,
  kind: ZoneKind
): MapAnnotation[] {
  return annotations.map((annotation) =>
    annotation.id === id && annotation.type === 'zone'
      ? { ...annotation, kind }
      : annotation
  )
}

/**
 * Mengubah warna zona tanpa menyentuh jenisnya.
 *
 * Warna disimpan terpisah dari `kind` supaya Admin bisa memakai dua zona
 * "Bongkar" berwarna berbeda di satu denah — misalnya bongkar kering dan
 * bongkar cair — tanpa harus menambah jenis zona baru.
 */
export function setZoneColor(
  annotations: MapAnnotation[],
  id: string,
  color: MapColor
): MapAnnotation[] {
  return annotations.map((annotation) =>
    annotation.id === id && annotation.type === 'zone'
      ? { ...annotation, color }
      : annotation
  )
}

/**
 * Menyembunyikan atau menampilkan satu elemen di SEMUA denah.
 *
 * Elemen yang disembunyikan tetap tersimpan, tetap bisa dipilih lewat daftar
 * lapisan, dan tetap ikut undo — jadi Admin bisa menyiapkan ulang denah
 * bertahap tanpa kehilangan pekerjaan yang belum selesai.
 */
export function setAnnotationHidden(
  annotations: MapAnnotation[],
  id: string,
  hidden: boolean
): MapAnnotation[] {
  return annotations.map((annotation) => {
    if (annotation.id !== id) return annotation
    if (hidden) return { ...annotation, hidden: true }
    // `hidden: false` sengaja TIDAK disimpan: bentuk tanpa kunci itu sama
    // artinya dan membuat perbandingan dengan data server tetap sama.
    const { hidden: _dropped, ...rest } = annotation
    return rest as MapAnnotation
  })
}

/**
 * Urutan elemen menentukan siapa yang di atas: elemen terakhir digambar
 * terakhir, jadi ia yang menangkap klik saat bertumpuk.
 *
 * Tanpa kendali urutan, dua kotak yang bertumpuk membuat yang bawah tidak bisa
 * dipilih sama sekali — satu-satunya jalan sebelumnya adalah menghapus yang
 * atas, dan itu bukan pilihan yang wajar.
 */
export function moveLayer(
  annotations: MapAnnotation[],
  id: string,
  direction: 'front' | 'back'
): MapAnnotation[] {
  const index = annotations.findIndex((annotation) => annotation.id === id)
  if (index < 0) return annotations
  const target = direction === 'front' ? index + 1 : index - 1
  if (target < 0 || target >= annotations.length) return annotations
  const next = [...annotations]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item!)
  return next
}

/**
 * Posisi dan ukuran zona dalam pecahan 0..1, dijepit ke dalam gambar.
 *
 * Ditulis untuk kolom angka di panel properti: menyeret sudut sampai sejajar
 * dengan garis dinding di denah CAD praktis mustahil, sedangkan mengetik
 * angka tidak.
 */
export function setZoneBox(
  annotations: MapAnnotation[],
  id: string,
  box: { x: number; y: number; w: number; h: number }
): MapAnnotation[] {
  return annotations.map((annotation) => {
    if (annotation.id !== id || annotation.type !== 'zone') return annotation
    const x = clamp(box.x, 0, 1 - MIN_BOX)
    const y = clamp(box.y, 0, 1 - MIN_BOX)
    return {
      ...annotation,
      x,
      y,
      w: clamp(box.w, MIN_BOX, 1 - x),
      h: clamp(box.h, MIN_BOX, 1 - y),
    }
  })
}

/**
 * Riwayat undo/redo sebagai daftar snapshot.
 *
 * `present` adalah keadaan yang sedang tampil. Menyimpan snapshot, bukan
 * operasi, karena operasi apa pun di atas snapshot selalu bisa diterapkan ke
 * snapshot lain — sedangkan menyimpan operasi berarti setiap operasi baru
 * harus menuliskan kebalikannya dengan benar, dan satu yang salah akan
 * menghasilkan undo yang merusak data tanpa terlihat.
 */
export type History = {
  past: MapAnnotation[][]
  present: MapAnnotation[]
  future: MapAnnotation[][]
}

export const MAX_HISTORY = 50

export function initHistory(annotations: MapAnnotation[]): History {
  return { past: [], present: annotations, future: [] }
}

export function commit(history: History, next: MapAnnotation[]): History {
  if (next === history.present) return history
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    // Perubahan baru membuang cabang redo: kalau tidak, tombol redo akan
    // memulihkan keadaan yang tidak lagi berhubungan dengan yang tampil.
    future: [],
  }
}

export function undo(history: History): History {
  if (history.past.length === 0) return history
  const previous = history.past[history.past.length - 1]!
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  }
}

export function redo(history: History): History {
  if (history.future.length === 0) return history
  const next = history.future[0]!
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  }
}

export function isDirty(history: History, saved: MapAnnotation[]): boolean {
  return JSON.stringify(history.present) !== JSON.stringify(saved)
}
