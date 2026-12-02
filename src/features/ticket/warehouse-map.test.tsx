import '@/styles/index.css'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { WarehouseMap } from '@/lib/api/types'
import { WarehouseMapView } from './warehouse-map'

/**
 * Denah pada tiket.
 *
 * Server sudah menjamin `warehouseMap` hanya ada bila sebuah dock yang punya
 * titik sudah ditugaskan, jadi komponen ini tidak perlu menjaga keadaan
 * setengah jadi. Yang diuji: denah tertutup sampai diminta, satu penanda per
 * dock, penanda dock yang ditugaskan bisa dibedakan — termasuk saat dua dock
 * kebetulan bertumpuk — dan denah bisa dibuka besar lalu di-zoom.
 *
 * Gambar memakai data URI: URL `/api/uploads/...` di lingkungan tes tidak
 * melayani berkas, sehingga `onError` langsung menyala dan penanda tidak pernah
 * dirender. Itu bukan keadaan yang ingin diuji di sini.
 */
const MAP_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"></svg>'
)}`

function makeMap(overrides: Partial<WarehouseMap> = {}): WarehouseMap {
  return {
    mapImageUrl: MAP_IMAGE,
    pinScale: 100,
    dockMapPoint: { dockCode: 'A1', x: 0.5, y: 0.5 },
    docks: [
      { dockCode: 'A1', x: 0.5, y: 0.5 },
      { dockCode: 'A2', x: 0.2, y: 0.8 },
    ],
    annotations: [],
    ...overrides,
  }
}

describe('WarehouseMapView', () => {
  it('tertutup secara bawaan, supaya QR dan status tetap terlihat', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)

    expect(screen.getByAltText('Denah gudang').elements().length).toBe(0)
    expect(
      screen.getByRole('button', { name: /Denah gudang/ }).elements().length
    ).toBe(1)
  })

  it('menampilkan gambar denah dan satu penanda per dock setelah dibuka', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))

    const image = screen.getByAltText('Denah gudang')
    expect(image.element().getAttribute('src')).toBe(MAP_IMAGE)
    expect(screen.getByTestId('map-dock').elements().length).toBe(1)
    expect(screen.getByTestId('map-dock-assigned').elements().length).toBe(1)
  })

  it('mengganti denah dengan pesan bila gambarnya gagal dimuat', async () => {
    // Tanpa penanganan ini penanda yang diposisikan dalam persen menumpuk di
    // kotak setinggi teks alternatif — terlihat seperti denah rusak, bukan
    // seperti gambar yang tidak tersedia.
    const screen = await render(
      <WarehouseMapView
        map={makeMap({ mapImageUrl: '/api/uploads/hilang.png' })}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))

    await vi.waitFor(() =>
      expect(
        screen.getByText('Denah gudang tidak dapat dimuat.').elements().length
      ).toBe(1)
    )
    expect(screen.getByTestId('map-dock-assigned').elements().length).toBe(0)
  })

  it('menyorot dock yang ditugaskan, bukan dock yang bertumpuk dengannya', async () => {
    // Dua dock di titik yang sama persis: membandingkan koordinat akan
    // menyorot keduanya, jadi penanda memakai kode dock.
    const screen = await render(
      <WarehouseMapView
        map={makeMap({
          dockMapPoint: { dockCode: 'A2', x: 0.5, y: 0.5 },
          docks: [
            { dockCode: 'A1', x: 0.5, y: 0.5 },
            { dockCode: 'A2', x: 0.5, y: 0.5 },
          ],
        })}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))

    expect(screen.getByTestId('map-dock-assigned').element().textContent).toBe(
      'A2'
    )
  })

  it('menjaga penanda di tepi tetap terlihat', async () => {
    const screen = await render(
      <WarehouseMapView
        map={makeMap({
          dockMapPoint: { dockCode: 'A1', x: 0, y: 1 },
          docks: [{ dockCode: 'A1', x: 0, y: 1 }],
        })}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))

    const marker = screen.getByTestId('map-dock-assigned').element()
    expect(marker.getAttribute('style')).toContain('left: 0%')
    expect(marker.getAttribute('style')).toContain('top: 100%')
  })

  it('membuka pratinjau besar saat gambarnya ditekan', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Perbesar denah' })
    )

    expect(screen.getByRole('dialog').elements().length).toBe(1)
    // Penanda di pratinjau memakai testid sendiri supaya tidak tertukar
    // dengan penanda di dalam kartu.
    expect(
      screen.getByTestId('preview-dock-assigned').element().textContent
    ).toBe('A1')
    expect(screen.getByTestId('preview-dock-code').element().textContent).toBe(
      'Dock Anda: A1'
    )
  })

  it('memperbesar dan mengembalikan pratinjau ke ukuran awal', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Perbesar denah' })
    )

    expect(screen.getByText('100%').elements().length).toBe(1)

    await userEvent.click(screen.getByRole('button', { name: 'Perbesar' }))
    expect(screen.getByText('125%').elements().length).toBe(1)

    await userEvent.click(screen.getByRole('button', { name: 'Ukuran awal' }))
    expect(screen.getByText('100%').elements().length).toBe(1)
  })

  it('menggeser pandangan dengan tombol panah saat diperbesar', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)
    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Perbesar denah' })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Perbesar' }))

    // Bingkai bisa dicapai dengan Tab; panah baru bekerja setelah ia fokus.
    const frame = screen.getByTestId('map-preview-frame').element()
    const content = () => frame.firstElementChild as HTMLElement
    frame.focus()
    const before = content().style.transform

    // Tanpa ini, pengguna papan ketik yang memperbesar hanya bisa melihat
    // bagian tengah denah.
    await userEvent.keyboard('{ArrowLeft}')
    expect(content().style.transform).not.toBe(before)
  })
})
