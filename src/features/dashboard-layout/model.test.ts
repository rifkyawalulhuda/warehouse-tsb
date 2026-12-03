import { describe, expect, it } from 'vitest'
import { defaultLayout, moveCard, normalizeLayout, toggleHidden } from './model'

const KNOWN = ['info', 'onsite', 'metrics', 'trend']

describe('normalizeLayout', () => {
  it('memakai susunan bawaan saat belum ada simpanan', () => {
    expect(normalizeLayout(null, KNOWN)).toEqual({ order: KNOWN, hidden: [] })
    expect(normalizeLayout(undefined, KNOWN)).toEqual({ order: KNOWN, hidden: [] })
  })

  it('membuang kunci yang tidak dikenal kode sekarang', () => {
    const saved = { cardOrder: ['trend', 'kartu-lama', 'info'], hidden: ['kartu-lama'] }
    expect(normalizeLayout(saved, KNOWN)).toEqual({
      order: ['trend', 'info', 'onsite', 'metrics'],
      hidden: [],
    })
  })

  it('membuang duplikat, menyisakan kemunculan pertama', () => {
    const saved = { cardOrder: ['trend', 'trend', 'info'], hidden: [] }
    expect(normalizeLayout(saved, KNOWN).order).toEqual(['trend', 'info', 'onsite', 'metrics'])
  })

  it('menaruh kartu baru di akhir, menurut urutan bawaan', () => {
    const saved = { cardOrder: ['trend'], hidden: [] }
    expect(normalizeLayout(saved, KNOWN).order).toEqual(['trend', 'info', 'onsite', 'metrics'])
  })

  it('jatuh ke bawaan saat simpanan kosong atau rusak', () => {
    expect(normalizeLayout({ cardOrder: [], hidden: [] }, KNOWN)).toEqual({
      order: KNOWN,
      hidden: [],
    })
    expect(normalizeLayout({ cardOrder: [], hidden: ['info'] }, KNOWN)).toEqual({
      order: KNOWN,
      hidden: [],
    })
  })

  it('menyaring hidden ke kunci yang tersisa', () => {
    const saved = { cardOrder: ['info', 'onsite'], hidden: ['onsite', 'hilang'] }
    expect(normalizeLayout(saved, KNOWN)).toEqual({
      order: ['info', 'onsite', 'metrics', 'trend'],
      hidden: ['onsite'],
    })
  })
})

describe('moveCard', () => {
  it('menukar dengan tetangga', () => {
    expect(moveCard(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveCard(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
  })

  it('tidak melakukan apa-apa di batas', () => {
    expect(moveCard(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
    expect(moveCard(['a', 'b'], 'b', 1)).toEqual(['a', 'b'])
  })

  it('mengembalikan salinan baru, bukan array yang sama', () => {
    const order = ['a', 'b']
    expect(moveCard(order, 'a', -1)).not.toBe(order)
  })
})

describe('toggleHidden', () => {
  it('menambah dan membuang', () => {
    expect(toggleHidden([], 'info')).toEqual(['info'])
    expect(toggleHidden(['info', 'trend'], 'info')).toEqual(['trend'])
  })
})

describe('defaultLayout', () => {
  it('semua tampil dalam urutan yang diberikan', () => {
    expect(defaultLayout(KNOWN)).toEqual({ order: KNOWN, hidden: [] })
  })
})
