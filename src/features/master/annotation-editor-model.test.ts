import { beforeEach, describe, expect, it } from 'vitest'
import {
  zoneColor,
  type MapAnnotation,
  type MapLabel,
  type MapZone,
} from '@/lib/map-annotations'
import {
  addLabel,
  addZone,
  commit,
  initHistory,
  isDirty,
  MAX_HISTORY,
  moveAnnotation,
  redo,
  removeAnnotation,
  resetAnnotationIds,
  moveLayer,
  resizeZone,
  setAnnotationHidden,
  setLabelSize,
  setZoneBox,
  setZoneColor,
  setZoneKind,
  undo,
  updateLabelText,
} from './annotation-editor-model'

/**
 * Model editor denah.
 *
 * Yang diuji adalah aturan yang, kalau salah, membuat Admin kehilangan
 * pekerjaan atau menaruh elemen di tempat yang tidak bisa diambil lagi:
 * jepitan tepi, batas minimum kotak, dan undo yang benar-benar mengembalikan
 * keadaan sebelumnya.
 */
function zone(overrides: Partial<MapZone> = {}): MapZone {
  return {
    type: 'zone',
    id: 'z1',
    kind: 'LOADING',
    x: 0.2,
    y: 0.2,
    w: 0.3,
    h: 0.2,
    ...overrides,
  }
}

function label(overrides: Partial<MapLabel> = {}): MapLabel {
  return {
    type: 'text',
    id: 't1',
    x: 0.5,
    y: 0.5,
    text: 'Pintu',
    size: 'md',
    ...overrides,
  }
}

beforeEach(() => resetAnnotationIds())

describe('menambah elemen', () => {
  it('menaruh zona baru di tengah gambar', () => {
    const [created] = addZone([], 'PARKING') as MapZone[]
    expect(created.type).toBe('zone')
    expect(created.kind).toBe('PARKING')
    expect(created.x + created.w / 2).toBeCloseTo(0.5)
    expect(created.y + created.h / 2).toBeCloseTo(0.5)
  })

  it('memberi id berbeda pada dua zona', () => {
    const list = addZone(addZone([], 'LOADING'), 'LOADING')
    expect(list[0]!.id).not.toBe(list[1]!.id)
  })

  it('menolak label yang hanya berisi spasi', () => {
    expect(addLabel([], '   ')).toHaveLength(0)
  })

  it('memotong label yang terlalu panjang', () => {
    const [created] = addLabel([], 'x'.repeat(200)) as MapLabel[]
    expect(created.text).toHaveLength(80)
  })
})

describe('memindahkan elemen', () => {
  it('menjepit zona agar seluruh kotaknya tetap di dalam gambar', () => {
    const [moved] = moveAnnotation([zone()], 'z1', 0.9, 0.9) as MapZone[]
    expect(moved.x + moved.w).toBeLessThanOrEqual(1.000001)
    expect(moved.y + moved.h).toBeLessThanOrEqual(1.000001)
  })

  it('menjepit zona yang ditarik ke arah negatif', () => {
    const [moved] = moveAnnotation([zone()], 'z1', -5, -5) as MapZone[]
    expect(moved.x).toBe(0)
    expect(moved.y).toBe(0)
  })

  it('hanya menjepit titik tengah label', () => {
    const [moved] = moveAnnotation([label()], 't1', 0.9, 0.9) as MapLabel[]
    expect(moved.x).toBe(1)
    expect(moved.y).toBe(1)
  })

  it('tidak menyentuh elemen lain', () => {
    const list = moveAnnotation([zone(), label()], 'z1', 0.1, 0.1)
    expect(list[1]).toEqual(label())
  })
})

describe('mengubah ukuran zona', () => {
  it('menjaga sudut kiri atas tetap saat menyeret sudut kanan bawah', () => {
    const [resized] = resizeZone([zone()], 'z1', 'se', 0.1, 0.1) as MapZone[]
    expect(resized.x).toBeCloseTo(0.2)
    expect(resized.y).toBeCloseTo(0.2)
    expect(resized.w).toBeCloseTo(0.4)
    expect(resized.h).toBeCloseTo(0.3)
  })

  it('menjaga sudut kanan bawah tetap saat menyeret sudut kiri atas', () => {
    const before = zone()
    const right = before.x + before.w
    const bottom = before.y + before.h
    const [resized] = resizeZone([before], 'z1', 'nw', 0.05, 0.05) as MapZone[]
    expect(resized.x + resized.w).toBeCloseTo(right)
    expect(resized.y + resized.h).toBeCloseTo(bottom)
  })

  it('tidak membiarkan kotak lebih kecil dari batas minimum', () => {
    const [resized] = resizeZone([zone()], 'z1', 'se', -5, -5) as MapZone[]
    expect(resized.w).toBeCloseTo(0.02)
    expect(resized.h).toBeCloseTo(0.02)
  })

  it('tidak membiarkan kotak keluar dari tepi kanan', () => {
    const [resized] = resizeZone([zone()], 'z1', 'se', 5, 5) as MapZone[]
    expect(resized.x + resized.w).toBeCloseTo(1)
    expect(resized.y + resized.h).toBeCloseTo(1)
  })

  it('mengabaikan label', () => {
    const list = resizeZone([label()], 't1', 'se', 0.1, 0.1)
    expect(list[0]).toEqual(label())
  })
})

describe('mengubah properti', () => {
  it('menolak teks kosong agar tidak ada kotak gelap tanpa isi', () => {
    const [updated] = updateLabelText([label()], 't1', '   ') as MapLabel[]
    expect(updated.text).toBe('Pintu')
  })

  it('memotong teks yang terlalu panjang', () => {
    const [updated] = updateLabelText(
      [label()],
      't1',
      'y'.repeat(200)
    ) as MapLabel[]
    expect(updated.text).toHaveLength(80)
  })

  it('mengubah ukuran teks', () => {
    const [updated] = setLabelSize([label()], 't1', 'lg') as MapLabel[]
    expect(updated.size).toBe('lg')
  })

  it('mengubah jenis zona', () => {
    const [updated] = setZoneKind([zone()], 'z1', 'QUEUE') as MapZone[]
    expect(updated.kind).toBe('QUEUE')
  })

  it('menghapus berdasarkan id', () => {
    expect(removeAnnotation([zone(), label()], 'z1')).toEqual([label()])
  })
})

describe('warna zona', () => {
  it('memakai warna bawaan jenis zona bila Admin belum memilih', () => {
    expect(zoneColor(zone())).toBe('green')
    expect(zoneColor(zone({ kind: 'QUEUE' }))).toBe('violet')
  })

  it('memakai warna pilihan Admin bila ada', () => {
    expect(zoneColor(zone({ color: 'red' }))).toBe('red')
  })

  it('menyimpan warna pilihan tanpa mengubah jenis zona', () => {
    const [updated] = setZoneColor([zone()], 'z1', 'teal') as MapZone[]
    expect(updated.color).toBe('teal')
    expect(updated.kind).toBe('LOADING')
  })

  it('mengabaikan label saat warna diubah', () => {
    const list = setZoneColor([label()], 't1', 'red')
    expect(list[0]).toEqual(label())
  })
})

describe('undo dan redo', () => {
  it('mengembalikan keadaan sebelumnya', () => {
    let history = initHistory([] as MapAnnotation[])
    history = commit(history, addZone(history.present, 'LOADING'))
    expect(history.present).toHaveLength(1)

    history = undo(history)
    expect(history.present).toHaveLength(0)

    history = redo(history)
    expect(history.present).toHaveLength(1)
  })

  it('tidak melakukan apa pun saat riwayat kosong', () => {
    const history = initHistory([] as MapAnnotation[])
    expect(undo(history)).toBe(history)
    expect(redo(history)).toBe(history)
  })

  it('membuang cabang redo saat ada perubahan baru', () => {
    let history = initHistory([] as MapAnnotation[])
    history = commit(history, addZone(history.present, 'LOADING'))
    history = undo(history)
    history = commit(history, addZone(history.present, 'PARKING'))
    expect(redo(history)).toBe(history)
  })

  it('tidak menambah riwayat saat keadaan tidak berubah', () => {
    const present = addZone([], 'LOADING')
    const history = initHistory(present)
    expect(commit(history, present)).toBe(history)
  })

  it('membatasi panjang riwayat', () => {
    let history = initHistory([] as MapAnnotation[])
    for (let index = 0; index < MAX_HISTORY + 10; index += 1) {
      history = commit(history, addZone(history.present, 'LOADING'))
    }
    expect(history.past.length).toBe(MAX_HISTORY)
  })

  it('mengembalikan keadaan yang sama persis setelah undo lalu redo berulang', () => {
    let history = initHistory([] as MapAnnotation[])
    history = commit(history, addZone(history.present, 'LOADING'))
    history = commit(history, addLabel(history.present, 'Pintu'))
    const final = history.present

    history = undo(undo(history))
    history = redo(redo(history))
    expect(history.present).toEqual(final)
  })
})

describe('isDirty', () => {
  it('menandai perubahan yang belum disimpan', () => {
    const saved = addZone([], 'LOADING')
    const history = commit(initHistory(saved), addZone(saved, 'PARKING'))
    expect(isDirty(history, saved)).toBe(true)
  })

  it('tidak menandai apa pun setelah dikembalikan ke keadaan tersimpan', () => {
    const saved = addZone([], 'LOADING')
    let history = commit(initHistory(saved), addZone(saved, 'PARKING'))
    history = undo(history)
    expect(isDirty(history, saved)).toBe(false)
  })
})

/**
 * Lapisan: menyembunyikan tanpa menghapus, dan menaikkan/menurunkan elemen.
 *
 * Yang diuji adalah jalan keluar dari keadaan yang dulu buntu: dua kotak
 * bertumpuk membuat yang bawah tidak bisa dipilih sama sekali, dan elemen yang
 * salah tempat hanya bisa dihilangkan — bukan disembunyikan.
 */
describe('setAnnotationHidden', () => {
  it('menandai elemen tersembunyi', () => {
    const list = addZone([], 'LOADING')
    expect(setAnnotationHidden(list, list[0]!.id, true)[0]).toMatchObject({
      hidden: true,
    })
  })

  it('membuang tanda itu saat ditampilkan lagi, bukan menyimpan false', () => {
    const list = addZone([], 'LOADING')
    const id = list[0]!.id
    const hidden = setAnnotationHidden(setAnnotationHidden(list, id, true), id, false)
    expect(hidden[0]).not.toHaveProperty('hidden')
  })
})

describe('moveLayer', () => {
  it('menaikkan elemen satu langkah ke depan', () => {
    const list: MapAnnotation[] = [
      zone({ id: 'a' }),
      zone({ id: 'b' }),
      zone({ id: 'c' }),
    ]
    const next = moveLayer(list, 'a', 'front')
    expect(next.map((item) => item.id)).toEqual(['b', 'a', 'c'])
  })

  it('menurunkan elemen satu langkah ke belakang', () => {
    const next = moveLayer([zone({ id: 'a' }), zone({ id: 'b' })], 'b', 'back')
    expect(next.map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('tidak berubah di ujung tumpukan', () => {
    const list = [zone({ id: 'a' }), zone({ id: 'b' })]
    expect(moveLayer(list, 'b', 'front')).toBe(list)
    expect(moveLayer(list, 'a', 'back')).toBe(list)
  })
})

describe('setZoneBox', () => {
  it('menulis posisi dan ukuran dari kolom angka', () => {
    const list = addZone([], 'LOADING')
    const next = setZoneBox(list, list[0]!.id, { x: 0.2, y: 0.3, w: 0.4, h: 0.25 })
    expect(next[0]).toMatchObject({ x: 0.2, y: 0.3, w: 0.4, h: 0.25 })
  })

  it('menjepit kotak ke dalam gambar dan tidak lebih kecil dari batas', () => {
    const list = addZone([], 'LOADING')
    const id = list[0]!.id
    const next = setZoneBox(list, id, { x: 0.99, y: 0.99, w: 0, h: 0 })
    expect(next[0]).toMatchObject({ x: 0.98, y: 0.98 })
    expect((next[0] as MapZone).w).toBeGreaterThanOrEqual(0.02)
  })
})
