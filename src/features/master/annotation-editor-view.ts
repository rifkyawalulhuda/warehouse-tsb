/**
 * Keadaan tampilan editor denah: alat aktif, zoom, dan geseran pandangan.
 *
 * Semua fungsi di sini murni dan tanpa React. Alasannya sama dengan model
 * anotasi: aturan zoom dan jepitan pandangan adalah hal yang paling mudah
 * salah dan paling sulit dilihat di layar — denah yang tergeser keluar bingkai
 * hanya tampak sebagai kotak kosong, tanpa pesan apa pun.
 */

/**
 * Alat aktif editor.
 *
 * Alat dibuat eksplisit karena tanpa itu dua arti bertabrakan pada satu klik:
 * kanvas kosong bisa berarti "batalkan pilihan" atau "taruh dock di sini".
 * Yang menang sebelumnya adalah dock yang sedang terpilih, sehingga Admin yang
 * bermaksud membatalkan pilihan diam-diam memindahkan dock.
 */
export type EditorTool = 'select' | 'zone' | 'text' | 'pin'

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4
export const ZOOM_STEP = 0.25

export type Pan = { x: number; y: number }

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function roundToStep(value: number) {
  // Zoom disimpan dalam kelipatan langkah supaya menekan perbesar lalu
  // memperkecil kembali ke angka yang sama persis, bukan 1.0000000000000002.
  return Math.round(value / ZOOM_STEP) * ZOOM_STEP
}

/**
 * Geseran pandangan dalam pecahan lebar bingkai.
 *
 * Isi yang diperbesar `zoom` kali menempati [0, zoom] bingkai. Supaya tidak ada
 * latar kosong yang terlihat, geseran harus berada di [1 - zoom, 0]: di 1 - zoom
 * tepi kanan isi menempel tepi kanan bingkai, di 0 tepi kiri menempel tepi kiri.
 */
export function clampPan(pan: Pan, zoom: number): Pan {
  const min = 1 - zoom
  return {
    x: clamp(pan.x, min, 0),
    y: clamp(pan.y, min, 0),
  }
}

export function zoomIn(zoom: number): number {
  return clamp(roundToStep(zoom + ZOOM_STEP), MIN_ZOOM, MAX_ZOOM)
}

export function zoomOut(zoom: number): number {
  return clamp(roundToStep(zoom - ZOOM_STEP), MIN_ZOOM, MAX_ZOOM)
}

/**
 * Zoom baru dengan titik tengah bingkai tetap di tempatnya.
 *
 * Tanpa ini, memperbesar selalu menarik pandangan ke sudut kiri atas, sehingga
 * area yang sedang Admin kerjakan melompat keluar layar dan harus dicari ulang
 * setiap kali menekan tombol perbesar.
 */
export function zoomAt(pan: Pan, fromZoom: number, toZoom: number): Pan {
  return zoomAtPoint(pan, fromZoom, toZoom, 0.5, 0.5)
}

/**
 * Zoom yang berpusat pada satu titik bingkai, dalam pecahan lebar dan tinggi.
 *
 * Dipakai roda mouse: Admin menunjuk bagian denah yang ingin diperiksa, jadi
 * bagian itu harus tetap di bawah kursornya. Kalau zoom berpusat di tengah
 * bingkai, area yang ditunjuk bergeser menjauh setiap kali roda diputar.
 *
 * Isi yang berada di bawah titik (px, py) sebelum zoom adalah
 * `(px - pan) / fromZoom`; setelah zoom ia harus kembali ke px, sehingga
 * `pan' = px - ((px - pan) / fromZoom) * toZoom`.
 *
 * Titiknya menerima pecahan (0.5 = tengah), bukan piksel, supaya fungsi ini
 * tidak perlu tahu ukuran bingkai — sama seperti `pan` sendiri.
 */
export function zoomAtPoint(
  pan: Pan,
  fromZoom: number,
  toZoom: number,
  px: number,
  py: number
): Pan {
  if (fromZoom <= 0) return { x: 0, y: 0 }
  // Zoom yang sama berarti pandangan tidak boleh bergerak sama sekali; rumus
  // di bawah akan mengembalikan nilai yang benar secara matematis, tapi
  // menghindari pembulatan membuatnya persis sama.
  if (fromZoom === toZoom) return pan
  return clampPan(
    {
      x: px - ((px - pan.x) / fromZoom) * toZoom,
      y: py - ((py - pan.y) / fromZoom) * toZoom,
    },
    toZoom
  )
}

/**
 * Kotak gambar di layar, dalam piksel.
 *
 * Sengaja menerima `DOMRect` (bukan bingkai kanvas): yang diukur adalah GAMBAR
 * setelah transformasi zoom dan geseran, jadi koordinat yang dihasilkan
 * langsung berupa pecahan 0..1 terhadap gambar — tanpa perlu tahu nilai zoom
 * maupun geseran sama sekali.
 *
 * Sebelumnya koordinat dihitung terhadap bingkai kanvas. Bingkai itu lebih
 * tinggi daripada gambar (baris grid diregangkan oleh panel sebelah), sehingga
 * titik yang diklik tersimpan puluhan persen lebih tinggi daripada tempat Admin
 * menunjuk, dan menyeret elemen membuatnya bergerak lebih lambat daripada
 * kursor. Mengukur gambar membuat kesalahan itu mustahil secara konstruksi.
 */
export type ScreenRect = { left: number; top: number; width: number; height: number }

/**
 * Titik klik menjadi koordinat gambar.
 *
 * Mengembalikan null bila klik jatuh di luar gambar: latar kanvas yang lebih
 * luas dari gambarnya bukan bagian denah, dan menaruh dock di sana menghasilkan
 * titik yang tidak menunjuk ruang apa pun.
 */
export function pointInImage(
  clientX: number,
  clientY: number,
  rect: ScreenRect
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0) return null
  const x = (clientX - rect.left) / rect.width
  const y = (clientY - rect.top) / rect.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x, y }
}

/**
 * Selisih piksel menjadi selisih ternormalisasi terhadap gambar.
 *
 * Dipakai seret dan ubah ukuran: memakai lebar gambar yang SEDANG TAMPIL
 * (sudah diskalakan zoom) membuat elemen mengikuti kursor persis, berapa pun
 * zoom-nya.
 */
export function deltaInImage(
  dx: number,
  dy: number,
  rect: ScreenRect
): { dx: number; dy: number } {
  if (rect.width <= 0 || rect.height <= 0) return { dx: 0, dy: 0 }
  return { dx: dx / rect.width, dy: dy / rect.height }
}

/**
 * Geseran pandangan yang menaruh satu titik gambar di tengah bingkai.
 *
 * Dipakai saat Admin memilih dock dari daftar ketika denah sedang diperbesar:
 * tanpa ini, dock yang dipilih bisa berada di luar layar dan tombolnya tampak
 * tidak melakukan apa pun.
 */
export function centerOn(point: { x: number; y: number }, zoom: number): Pan {
  return clampPan({ x: 0.5 - zoom * point.x, y: 0.5 - zoom * point.y }, zoom)
}
