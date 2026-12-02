import { describe, expect, it } from 'vitest'
import {
  PREVIEW_MAX_ZOOM,
  PREVIEW_MIN_ZOOM,
  clampPan,
  clampZoom,
  fitSize,
  zoomAt,
  zoomIn,
  zoomOut,
} from './map-zoom'

/**
 * Matematika pratinjau denah.
 *
 * Yang paling mudah salah dan paling sulit dilihat di layar: denah yang
 * tergeser keluar bingkai hanya tampak sebagai kotak kosong, dan zoom yang
 * tidak berpusat di jari membuat gambar "kabur" ke arah yang salah. Karena itu
 * semua aturan diuji di sini sebagai angka, bukan lewat tangkapan layar.
 */

const frame = { w: 1000, h: 600 }

describe('fitSize', () => {
  it('memaskan gambar lebar ke lebar bingkai', () => {
    expect(fitSize({ w: 2000, h: 1000 }, frame)).toEqual({ w: 1000, h: 500 })
  })

  it('memaskan gambar tinggi ke tinggi bingkai', () => {
    expect(fitSize({ w: 1000, h: 2000 }, frame)).toEqual({ w: 300, h: 600 })
  })

  it('mengembalikan nol bila ukuran belum diketahui', () => {
    expect(fitSize({ w: 0, h: 0 }, frame)).toEqual({ w: 0, h: 0 })
    expect(fitSize({ w: 100, h: 100 }, { w: 0, h: 0 })).toEqual({ w: 0, h: 0 })
  })
})

describe('zoom', () => {
  it('menahan zoom di dalam batas', () => {
    expect(clampZoom(0.1)).toBe(PREVIEW_MIN_ZOOM)
    expect(clampZoom(99)).toBe(PREVIEW_MAX_ZOOM)
  })

  it('berjalan dalam kelipatan langkah dan kembali ke angka semula', () => {
    expect(zoomIn(1)).toBe(1.25)
    expect(zoomOut(zoomIn(1))).toBe(1)
    expect(zoomOut(1)).toBe(1)
  })
})

describe('clampPan', () => {
  it('mengunci gambar di tengah saat belum diperbesar', () => {
    expect(clampPan({ x: 120, y: -80 }, 1, { w: 1000, h: 600 }, frame)).toEqual(
      { x: 0, y: 0 }
    )
  })

  it('membatasi geseran pada sisa ruang tiap sumbu', () => {
    // 2x: isi 2000x1200, sisa 1000x600 => geseran maksimum 500x300.
    expect(
      clampPan({ x: 900, y: -900 }, 2, { w: 1000, h: 600 }, frame)
    ).toEqual({ x: 500, y: -300 })
  })

  it('tidak mengizinkan geser pada sumbu yang masih lebih sempit', () => {
    // Isi 300x600 di bingkai 1000x600: pada 2x lebarnya 600, masih lebih
    // sempit dari bingkai, jadi sumbu X harus tetap di tengah.
    expect(clampPan({ x: 200, y: 0 }, 2, { w: 300, h: 600 }, frame)).toEqual({
      x: 0,
      y: 0,
    })
  })
})

describe('zoomAt', () => {
  it('menjaga titik di bawah kursor tetap di tempatnya', () => {
    const content = { w: 1000, h: 600 }
    const focus = { x: 750, y: 300 }
    // Titik isi di bawah kursor sebelum zoom, relatif terhadap titik tengah.
    const before = (focus.x - frame.w / 2 - 0) / 1

    const pan = zoomAt({ x: 0, y: 0 }, 1, 2, focus, content, frame)
    const after = (focus.x - frame.w / 2 - pan.x) / 2

    expect(after).toBeCloseTo(before)
  })

  it('kembali ke tengah saat zoom dikembalikan ke 1', () => {
    const content = { w: 1000, h: 600 }
    const zoomed = zoomAt(
      { x: 0, y: 0 },
      1,
      2,
      { x: 100, y: 100 },
      content,
      frame
    )
    expect(zoomed).not.toEqual({ x: 0, y: 0 })
    expect(zoomAt(zoomed, 2, 1, { x: 100, y: 100 }, content, frame)).toEqual({
      x: 0,
      y: 0,
    })
  })
})
