import { describe, expect, it } from 'vitest'
import type { InfoItem } from '@/lib/api/types'
import {
  countInfoByKind,
  dateRail,
  filterInfoItems,
  findInfoItem,
  kindFromParam,
  kindToParam,
  nextInfoItem,
  parseInfoSearch,
  sortInfoItems,
  unreadAnnouncementCount,
} from './lib'

function makeItem(partial: Partial<InfoItem> & Pick<InfoItem, 'id'>): InfoItem {
  return {
    kind: 'ANNOUNCEMENT',
    title: `Judul ${partial.id}`,
    body: '',
    warehouseId: null,
    warehouseName: null,
    isPinned: false,
    publishedAt: '2026-12-03T02:00:00.000Z',
    expiresAt: null,
    steps: [],
    read: true,
    ...partial,
  }
}

describe('parseInfoSearch', () => {
  it('mempertahankan jenis yang dikenal dan membuang yang asing', () => {
    expect(parseInfoSearch({ jenis: 'guide' })).toEqual({ jenis: 'guide' })
    expect(parseInfoSearch({ jenis: 'lain' })).toEqual({})
  })

  it('membuang q kosong tetapi mempertahankan teks', () => {
    expect(parseInfoSearch({ q: '  ' })).toEqual({})
    expect(parseInfoSearch({ q: 'timbang' })).toEqual({ q: 'timbang' })
  })
})

describe('jenis parameter', () => {
  it('bolak-balik param ↔ jenis', () => {
    expect(kindFromParam('announcement')).toBe('ANNOUNCEMENT')
    expect(kindFromParam(undefined)).toBeNull()
    expect(kindToParam('GUIDE')).toBe('guide')
  })
})

describe('filterInfoItems', () => {
  const items = [
    makeItem({ id: 'a', kind: 'ANNOUNCEMENT', title: 'Jadwal bongkar' }),
    makeItem({
      id: 'b',
      kind: 'GUIDE',
      title: 'Cara menimbang',
      body: 'Masuk ke jembatan timbang',
      steps: [
        {
          id: 's1',
          title: null,
          body: 'Tekan tombol hijau',
          imageUrl: null,
          videoUrl: null,
        },
      ],
    }),
    makeItem({ id: 'c', kind: 'HOURS', title: 'Jam kantor' }),
  ]

  it('menyaring menurut jenis', () => {
    expect(filterInfoItems(items, { kind: 'GUIDE' }).map((i) => i.id)).toEqual(
      ['b']
    )
  })

  it('mencari di judul, isi, dan langkah tanpa peka huruf', () => {
    expect(filterInfoItems(items, { q: 'TIMBANG' }).map((i) => i.id)).toEqual([
      'b',
    ])
    expect(filterInfoItems(items, { q: 'tombol hijau' }).map((i) => i.id)).toEqual(
      ['b']
    )
  })

  it('menggabungkan jenis dan teks', () => {
    expect(filterInfoItems(items, { kind: 'HOURS', q: 'timbang' })).toEqual([])
  })
})

describe('countInfoByKind', () => {
  it('menghitung total dan per jenis', () => {
    const items = [
      makeItem({ id: 'a', kind: 'ANNOUNCEMENT' }),
      makeItem({ id: 'b', kind: 'GUIDE' }),
      makeItem({ id: 'c', kind: 'GUIDE' }),
    ]
    expect(countInfoByKind(items)).toEqual({
      all: 3,
      ANNOUNCEMENT: 1,
      HOURS: 0,
      GUIDE: 2,
    })
  })
})

describe('findInfoItem & nextInfoItem', () => {
  const items = [
    makeItem({ id: 'a' }),
    makeItem({ id: 'b' }),
    makeItem({ id: 'c' }),
  ]

  it('mencari item menurut id', () => {
    expect(findInfoItem(items, 'b')?.id).toBe('b')
    expect(findInfoItem(items, 'x')).toBeUndefined()
    expect(findInfoItem(items, undefined)).toBeUndefined()
  })

  it('nextInfoItem hanya melihat daftar yang diberikan', () => {
    expect(nextInfoItem(items.slice(0, 2), 'a')?.id).toBe('b')
    expect(nextInfoItem(items.slice(0, 2), 'b')).toBeUndefined()
    expect(nextInfoItem(items, 'x')).toBeUndefined()
  })
})

describe('dateRail', () => {
  it('memakai zona waktu gudang, bukan zona peramban', () => {
    // 18:30 UTC = 01:30 keesokan harinya di Asia/Jakarta.
    const rail = dateRail('2026-12-03T18:30:00.000Z', 'id-ID')
    expect(rail?.day).toBe('04')
    expect(rail?.month).toBeTruthy()
  })

  it('nilai kosong atau rusak menjadi null', () => {
    expect(dateRail(null)).toBeNull()
    expect(dateRail('bukan tanggal')).toBeNull()
  })
})

describe('sortInfoItems', () => {
  it('mengangkat pengumuman belum dibaca di dalam bloknya', () => {
    const items = [
      makeItem({ id: 'h', kind: 'HOURS' }),
      makeItem({ id: 'a1', kind: 'ANNOUNCEMENT', read: true }),
      makeItem({ id: 'a2', kind: 'ANNOUNCEMENT', read: false }),
      makeItem({ id: 'a3', kind: 'ANNOUNCEMENT', read: true }),
      makeItem({ id: 'a4', kind: 'ANNOUNCEMENT', read: false }),
      makeItem({ id: 'g', kind: 'GUIDE' }),
    ]
    expect(sortInfoItems(items).map((i) => i.id)).toEqual([
      'h',
      'a2',
      'a4',
      'a1',
      'a3',
      'g',
    ])
  })

  it('membiarkan urutan bila pengumuman tidak bersambung', () => {
    const items = [
      makeItem({ id: 'a1', kind: 'ANNOUNCEMENT', read: true }),
      makeItem({ id: 'h', kind: 'HOURS' }),
      makeItem({ id: 'a2', kind: 'ANNOUNCEMENT', read: false }),
    ]
    expect(sortInfoItems(items).map((i) => i.id)).toEqual(['a1', 'h', 'a2'])
  })
})

describe('unreadAnnouncementCount', () => {
  it('hanya menghitung pengumuman belum dibaca', () => {
    const items = [
      makeItem({ id: 'a1', kind: 'ANNOUNCEMENT', read: false }),
      makeItem({ id: 'a2', kind: 'ANNOUNCEMENT', read: true }),
      makeItem({ id: 'h', kind: 'HOURS', read: false }),
      makeItem({ id: 'g', kind: 'GUIDE' }),
    ]
    expect(unreadAnnouncementCount(items)).toBe(1)
  })
})
