import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  clampPan,
  zoomIn,
  zoomOut,
  zoomAt,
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
