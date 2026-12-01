import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { WarehouseMapEditor } from '@/lib/api/types'
import type { MapAnnotation } from '@/lib/map-annotations'
import { WarehouseMapSection } from './warehouse-map-section'

/**
 * Editor denah gudang.
 *
 * Yang diuji adalah janji ke Admin, bukan gambarnya: dock yang belum
 * ditempatkan harus terlihat sebagai daftar yang menunggu, dan peringatan
 * "gambar sudah diganti" tidak boleh hilang sendiri — peta yang meleset lebih
 * buruk daripada tidak ada peta.
 */
const docks: WarehouseMapEditor['docks'] = [
  { id: 1, dockCode: 'A1', areaName: 'Area A', mapX: 0.5, mapY: 0.5 },
  { id: 2, dockCode: 'A2', areaName: null, mapX: null, mapY: null },
]

const warehouses = [{ id: 1, name: 'Gudang A' }]

function makeMap(
  overrides: Partial<WarehouseMapEditor> = {}
): WarehouseMapEditor {
  return {
    mapImageUrl: '/api/uploads/x.png',
    mapPointsStale: false,
    annotations: [],
    docks,
    ...overrides,
  }
}

describe('WarehouseMapSection', () => {
  it('menampilkan dock yang belum punya titik', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    expect(screen.getByText('1 dock belum ditempatkan').elements().length).toBe(
      1
    )
    expect(screen.getByText('A2').elements().length).toBeGreaterThan(0)
  })

  it('menampilkan peringatan setelah gambar denah diganti', async () => {
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap({ mapPointsStale: true })}
      />
    )
    expect(
      screen.getByText(/Gambar denah sudah diganti/).elements().length
    ).toBe(1)
    expect(
      screen.getByRole('button', { name: 'Titik sudah benar' }).elements()
        .length
    ).toBe(1)
  })

  it('tidak menampilkan peringatan bila titik masih sesuai', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    expect(
      screen.getByText(/Gambar denah sudah diganti/).elements().length
    ).toBe(0)
  })

  it('memanggil onConfirm saat Admin menyatakan titik sudah benar', async () => {
    const onConfirm = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap({ mapPointsStale: true })}
        onConfirm={onConfirm}
      />
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Titik sudah benar' })
    )
    expect(onConfirm).toHaveBeenCalled()
  })

  it('meminta gambar bila gudang belum punya denah', async () => {
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap({ mapImageUrl: null })}
      />
    )
    expect(screen.getByText('Belum ada denah').elements().length).toBe(1)
  })

  it('tidak menyebut dock yang belum ditempatkan bila semuanya sudah', async () => {
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap({ docks: [docks[0]] })}
      />
    )
    expect(screen.getByText(/belum ditempatkan/).elements().length).toBe(0)
  })

  it('menambah zona lewat panel alat', async () => {
    const onSaveAnnotations = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onSaveAnnotations={onSaveAnnotations}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Tambah zona' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan denah' }))
    expect(onSaveAnnotations).toHaveBeenCalledTimes(1)
    const saved = onSaveAnnotations.mock.calls[0]![0] as MapAnnotation[]
    expect(saved).toHaveLength(1)
    expect(saved[0]!.type).toBe('zone')
  })

  it('mengurungkan penambahan sebelum disimpan', async () => {
    const onSaveAnnotations = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onSaveAnnotations={onSaveAnnotations}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Tambah zona' }))
    expect(
      screen.getByText('Ada perubahan yang belum disimpan').elements().length
    ).toBe(1)
    await userEvent.click(screen.getByRole('button', { name: 'Urungkan' }))
    expect(
      screen.getByText('Ada perubahan yang belum disimpan').elements().length
    ).toBe(0)
  })

  it('menonaktifkan Simpan bila tidak ada perubahan', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    const save = screen.getByRole('button', { name: 'Simpan denah' })
    expect(save.element().hasAttribute('disabled')).toBe(true)
  })

  it('menyimpan warna yang dipilih Admin untuk zona', async () => {
    const onSaveAnnotations = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onSaveAnnotations={onSaveAnnotations}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Tambah zona' }))
    await userEvent.click(screen.getByRole('button', { name: 'Merah' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan denah' }))

    const saved = onSaveAnnotations.mock.calls[0]![0] as MapAnnotation[]
    expect(saved[0]).toMatchObject({ type: 'zone', color: 'red' })
  })
})
