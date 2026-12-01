import { describe, expect, it } from 'vitest'
import {
  clampTextScale,
  labelFontSize,
  labelScale,
  labelStyle,
  LEGACY_TEXT_FONT_SIZE,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
} from './map-text'

describe('clampTextScale', () => {
  it('memakai 100 bila nilainya tidak ada atau bukan angka', () => {
    expect(clampTextScale(undefined)).toBe(100)
    expect(clampTextScale(null)).toBe(100)
    expect(clampTextScale(Number.NaN)).toBe(100)
    expect(clampTextScale(Number.POSITIVE_INFINITY)).toBe(100)
  })

  it('menjepit ke rentang yang bisa dipilih penggeser', () => {
    expect(clampTextScale(10)).toBe(TEXT_SCALE_MIN)
    expect(clampTextScale(9000)).toBe(TEXT_SCALE_MAX)
    expect(clampTextScale(150)).toBe(150)
  })

  it('membulatkan pecahan', () => {
    expect(clampTextScale(133.7)).toBe(134)
  })
})

describe('labelScale', () => {
  it('memakai scale bila ada', () => {
    expect(labelScale({ size: 'md', scale: 180 })).toBe(180)
  })

  /**
   * Label lama hanya menyimpan `size` (sm/md/lg). Membacanya harus tetap
   * memberi ukuran yang masuk akal, bukan 100 untuk semuanya — kalau tidak,
   * denah yang sudah dibuat Admin berubah rupa saat fitur ini ditambahkan.
   */
  it('menerjemahkan ukuran lama ke skala yang setara', () => {
    expect(labelScale({ size: 'sm' })).toBe(70)
    expect(labelScale({ size: 'md' })).toBe(100)
    expect(labelScale({ size: 'lg' })).toBe(140)
  })

  it('menjepit scale yang tidak masuk akal', () => {
    expect(labelScale({ size: 'md', scale: 9000 })).toBe(TEXT_SCALE_MAX)
    expect(labelScale({ size: 'md', scale: 1 })).toBe(TEXT_SCALE_MIN)
  })
})

describe('labelFontSize', () => {
  it('pada 100% sama dengan ukuran sedang yang lama', () => {
    expect(labelFontSize(100)).toBe('clamp(10px, 2cqw, 20px)')
  })

  it('membesar dan mengecil bersama skala', () => {
    expect(labelFontSize(200)).toBe('clamp(20px, 4cqw, 40px)')
    expect(labelFontSize(140)).toBe('clamp(14px, 2.8cqw, 28px)')
  })

  /**
   * Batas bawah sengaja tidak mengecil sampai tak terbaca. Di denah sempit,
   * teks 4px lebih buruk daripada teks yang sedikit menutupi peta.
   */
  it('tidak pernah turun di bawah lantai keterbacaan', () => {
    expect(labelFontSize(50)).toBe('clamp(9px, 1cqw, 10px)')
    expect(labelFontSize(1)).toBe(labelFontSize(TEXT_SCALE_MIN))
  })

  it('menjepit skala di luar rentang', () => {
    expect(labelFontSize(9000)).toBe(labelFontSize(TEXT_SCALE_MAX))
  })

  it('selalu memakai cqw supaya ikut lebar denah', () => {
    for (const scale of [50, 100, 175, 250]) {
      expect(labelFontSize(scale)).toContain('cqw')
    }
  })
})

describe('labelStyle', () => {
  /**
   * Label yang belum pernah disentuh Admin tidak boleh berubah rupa saat fitur
   * penggeser ditambahkan. Karena itu label tanpa `scale` memakai tabel lama
   * apa adanya, bukan dihitung ulang dari skala.
   */
  it('label tanpa scale memakai tabel ukuran lama apa adanya', () => {
    expect(labelStyle({ size: 'sm' })).toBe(LEGACY_TEXT_FONT_SIZE.sm)
    expect(labelStyle({ size: 'md' })).toBe(LEGACY_TEXT_FONT_SIZE.md)
    expect(labelStyle({ size: 'lg' })).toBe(LEGACY_TEXT_FONT_SIZE.lg)
  })

  it('label yang punya scale memakai skalanya, bukan ukuran lamanya', () => {
    expect(labelStyle({ size: 'sm', scale: 200 })).toBe(labelFontSize(200))
    expect(labelStyle({ size: 'lg', scale: 60 })).toBe(labelFontSize(60))
  })

  it('scale 0 tetap dihormati sebagai nilai yang dijepit, bukan dianggap kosong', () => {
    expect(labelStyle({ size: 'md', scale: 0 })).toBe(labelFontSize(0))
  })
})
