import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  centerOn,
  clampPan,
  deltaInImage,
  pointInImage,
  zoomAt,
  zoomAtPoint,
  zoomIn,
  zoomOut,
  type Pan,
} from './annotation-editor-view'

/**
 * Zoom dan geser pandangan pada editor denah.
 *
 * Yang diuji adalah aturan yang menjaga denah tetap bisa dipakai, bukan
 * angkanya: pada zoom 1 tidak boleh ada geseran sama sekali (kalau ada, Admin
 * bisa menggeser denah keluar dari pandangan dan tidak menemukannya lagi), dan
 * pada zoom berapa pun tepi gambar tidak boleh masuk ke dalam bingkai —
 * begitu masuk, ada area denah yang tidak bisa dilihat dan tidak bisa diklik.
 */
describe('clampPan', () => {
  it('memaksa geseran nol pada zoom 1', () => {
    expect(clampPan({ x: -0.5, y: 0.3 }, 1)).toEqual({ x: 0, y: 0 })
  })

  it('membatasi geseran agar tepi gambar tidak masuk bingkai', () => {
    // Pada zoom 2, isi dua kali lebar bingkai, jadi geseran paling jauh -1
    // dan paling dekat 0. Nilai di luar itu akan memperlihatkan latar kosong.
    expect(clampPan({ x: -3, y: -3 }, 2)).toEqual({ x: -1, y: -1 })
    expect(clampPan({ x: 2, y: 2 }, 2)).toEqual({ x: 0, y: 0 })
  })

  it('menerima geseran yang masih di dalam batas', () => {
    expect(clampPan({ x: -0.5, y: -0.25 }, 2)).toEqual({ x: -0.5, y: -0.25 })
  })
})

describe('zoomIn dan zoomOut', () => {
  it('menaikkan zoom satu langkah', () => {
    expect(zoomIn(1)).toBe(1 + ZOOM_STEP)
  })

  it('tidak melewati batas atas', () => {
    expect(zoomIn(MAX_ZOOM)).toBe(MAX_ZOOM)
    expect(zoomIn(MAX_ZOOM - 0.1)).toBe(MAX_ZOOM)
  })

  it('tidak turun di bawah 1 — denah tidak boleh lebih kecil dari bingkai', () => {
    expect(zoomOut(MIN_ZOOM)).toBe(MIN_ZOOM)
    expect(zoomOut(1 + ZOOM_STEP)).toBe(1)
  })
})

describe('zoomAt', () => {
  it('menjaga titik di tengah bingkai tetap di tengah setelah zoom', () => {
    // Titik tengah bingkai, dalam koordinat isi, adalah 0.5 saat belum
    // digeser. Setelah zoom 2x, titik itu harus tetap di tengah: geseran
    // yang benar adalah -0.5, bukan 0.
    const next = zoomAt({ x: 0, y: 0 }, 1, 2)
    expect(next.x).toBeCloseTo(-0.5)
    expect(next.y).toBeCloseTo(-0.5)
  })

  it('mengembalikan geseran ke nol saat kembali ke zoom 1', () => {
    expect(zoomAt({ x: -0.5, y: -0.5 }, 2, 1)).toEqual({ x: 0, y: 0 })
  })

  it('menghasilkan geseran yang sudah dijepit', () => {
    const next: Pan = zoomAt({ x: 0.9, y: 0.9 }, 1, 3)
    expect(next.x).toBeLessThanOrEqual(0)
    expect(next.x).toBeGreaterThanOrEqual(1 - 3)
  })
})

/**
 * Zoom yang berpusat pada kursor.
 *
 * Tombol perbesar selalu berpusat di tengah bingkai, dan itu benar untuk
 * tombol: Admin tidak menunjuk apa pun saat menekannya. Roda mouse berbeda —
 * Admin menunjuk persis bagian denah yang ingin ia periksa. Kalau zoom
 * berpusat di tengah, bagian itu bergeser menjauh dari kursor dan harus
 * dicari ulang setiap kali roda diputar.
 */
describe('zoomAtPoint', () => {
  it('menjaga titik di bawah kursor tetap di bawah kursor', () => {
    // Kursor di 3/4 lebar bingkai, belum digeser, zoom 1 -> 2.
    const next = zoomAtPoint({ x: 0, y: 0 }, 1, 2, 0.75, 0.75)
    // Isi yang sama harus tetap berada di 3/4 bingkai: (0.75 - pan) / 2.
    expect((0.75 - next.x) / 2).toBeCloseTo(0.75)
    expect((0.75 - next.y) / 2).toBeCloseTo(0.75)
  })

  it('sama dengan zoomAt bila kursor berada di tengah', () => {
    expect(zoomAtPoint({ x: -0.3, y: -0.2 }, 2, 3, 0.5, 0.5)).toEqual(
      zoomAt({ x: -0.3, y: -0.2 }, 2, 3)
    )
  })

  it('menjepit hasilnya supaya tidak ada latar kosong yang terlihat', () => {
    // Memperkecil dengan kursor di tepi kanan mendorong geseran ke arah
    // positif, yang akan memperlihatkan latar di kiri bingkai.
    const next = zoomAtPoint({ x: -1, y: -1 }, 2, 1.5, 0.9, 0.9)
    expect(next.x).toBeLessThanOrEqual(0)
    expect(next.x).toBeGreaterThanOrEqual(1 - 1.5)
  })

  it('tidak bergeser saat zoom tidak berubah', () => {
    expect(zoomAtPoint({ x: -0.4, y: -0.6 }, 2, 2, 0.2, 0.8)).toEqual({
      x: -0.4,
      y: -0.6,
    })
  })
})

/**
 * Koordinat yang diukur dari kotak GAMBAR, bukan kotak kanvas.
 *
 * Kanvas lebih tinggi daripada gambar karena baris grid diregangkan panel
 * sebelah. Selama hitungannya memakai kotak kanvas, klik tersimpan puluhan
 * persen lebih tinggi daripada tempat Admin menunjuk, dan seret membuat elemen
 * bergerak lebih lambat daripada kursor. Aturan-aturan di bawah mengunci
 * perilaku yang benar.
 */
describe('pointInImage', () => {
  const rect = { left: 100, top: 50, width: 800, height: 600 }

  it('mengembalikan pecahan terhadap gambar, bukan terhadap kanvas', () => {
    expect(pointInImage(100, 50, rect)).toEqual({ x: 0, y: 0 })
    expect(pointInImage(500, 350, rect)).toEqual({ x: 0.5, y: 0.5 })
    expect(pointInImage(900, 650, rect)).toEqual({ x: 1, y: 1 })
  })

  it('menolak klik di luar gambar', () => {
    // Klik di area latar di bawah gambar: dulu diterima dan menghasilkan titik
    // yang tidak menunjuk ruang apa pun di denah.
    expect(pointInImage(500, 700, rect)).toBeNull()
    expect(pointInImage(500, 40, rect)).toBeNull()
    expect(pointInImage(60, 300, rect)).toBeNull()
  })

  it('menolak kotak gambar yang belum punya ukuran', () => {
    expect(pointInImage(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toBeNull()
  })
})

describe('deltaInImage', () => {
  it('membagi pergeseran dengan ukuran gambar yang sedang tampil', () => {
    // 120 px pada gambar setinggi 472 px berarti 25,4% tinggi gambar — bukan
    // 17,2% seperti kalau dibagi tinggi kanvas 699 px.
    expect(deltaInImage(0, 120, { left: 0, top: 0, width: 670, height: 472 }))
      .toMatchObject({ dx: 0, dy: 120 / 472 })
  })

  it('mengikuti zoom karena kotak gambar yang dipakai sudah diskalakan', () => {
    const atZoom2 = deltaInImage(0, 120, { left: 0, top: 0, width: 1340, height: 944 })
    expect(atZoom2.dy).toBeCloseTo(120 / 944)
  })

  it('tidak membagi nol', () => {
    expect(deltaInImage(20, 20, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      dx: 0,
      dy: 0,
    })
  })
})

describe('centerOn', () => {
  it('menaruh titik di tengah bingkai', () => {
    // zoom 2: titik 60% lebar gambar ditaruh di tengah bingkai.
    const pan = centerOn({ x: 0.6, y: 0.4 }, 2)
    expect(pan.x).toBeCloseTo(-0.7)
    expect(pan.y).toBeCloseTo(-0.3)
  })

  it('menjepit di tepi supaya tidak ada latar kosong', () => {
    const pan = centerOn({ x: 0, y: 0 }, 2)
    expect(pan.x).toBe(0)
    expect(pan.y).toBe(0)
  })

  it('tidak bergeser pada zoom 1 karena seluruh denah sudah terlihat', () => {
    expect(centerOn({ x: 0.7, y: 0.3 }, 1)).toEqual({ x: 0, y: 0 })
  })
})
