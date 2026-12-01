import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { MapCanvas, MapMarker } from './map-canvas'

/**
 * Penanda denah tidak boleh digambar sebelum gambarnya punya ukuran.
 *
 * Sebelum diperbaiki, `<img>` belum punya tinggi intrinsic saat halaman
 * dibuka, jadi wadahnya setinggi 0 px. Setiap penanda berposisi `top: 40%`
 * dari 0 px — artinya SEMUA penanda menumpuk di sudut kiri atas, lalu
 * melompat ke tempatnya begitu gambar selesai dimuat. Di koneksi gudang yang
 * lambat, itu terlihat sebagai peta yang salah selama satu sampai tiga detik.
 */
const marker = (label: string) => (
  <MapMarker x={0.5} y={0.5} label={label} ariaLabel={label} tone='occupied' />
)

// PNG 1×1 yang pasti valid: cukup untuk memicu `load`.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

describe('MapCanvas', () => {
  it('menahan ruang sebelum gambar dimuat, bukan setinggi nol', async () => {
    await render(
      <MapCanvas imageUrl='https://invalid.invalid/never.png' alt='Denah'>
        {marker('A1')}
      </MapCanvas>
    )

    const frame = document.querySelector('[data-map-frame]')
    expect(frame).not.toBeNull()
    // Ada rasio cadangan, jadi wadah punya tinggi sebelum gambar tiba.
    expect(frame!.getAttribute('style')).toContain('aspect-ratio')
  })

  it('tidak menggambar penanda sebelum gambar siap', async () => {
    const screen = await render(
      <MapCanvas imageUrl='https://invalid.invalid/never.png' alt='Denah'>
        {marker('A1')}
      </MapCanvas>
    )

    expect(screen.getByLabelText('A1').elements().length).toBe(0)
  })

  it('menggambar penanda setelah gambar dimuat', async () => {
    const screen = await render(
      <MapCanvas imageUrl={PIXEL} alt='Denah'>
        {marker('B2')}
      </MapCanvas>
    )

    await expect
      .poll(() => screen.getByLabelText('B2').elements().length)
      .toBe(1)
  })

  it('menyembunyikan penanda lagi saat gambar diganti', async () => {
    // Ganti gudang berarti ganti gambar. Kalau status "siap" tidak direset,
    // penanda gambar LAMA langsung digambar di atas gambar baru yang belum
    // termuat — posisinya milik denah yang salah.
    const screen = await render(
      <MapCanvas imageUrl={PIXEL} alt='Denah'>
        {marker('C3')}
      </MapCanvas>
    )
    await expect
      .poll(() => screen.getByLabelText('C3').elements().length)
      .toBe(1)

    await screen.rerender(
      <MapCanvas imageUrl='https://invalid.invalid/never.png' alt='Denah lain'>
        {marker('C3')}
      </MapCanvas>
    )

    expect(screen.getByLabelText('C3').elements().length).toBe(0)
  })

  it('tidak menggambar penanda di atas gambar yang gagal dimuat', async () => {
    // `onError` pernah diperlakukan sama dengan `onLoad`, sehingga wadah
    // kembali setinggi nol dan semua penanda menumpuk di sudut kiri atas —
    // persis bug yang ingin dicegah, hanya lewat jalur lain.
    const screen = await render(
      <MapCanvas imageUrl='https://invalid.invalid/never.png' alt='Denah'>
        {marker('D4')}
      </MapCanvas>
    )

    await expect
      .poll(() => document.querySelectorAll('[data-map-error]').length)
      .toBe(1)
    expect(screen.getByLabelText('D4').elements().length).toBe(0)
    // Ruang tetap ditahan supaya tata letak tidak melompat.
    const frame = document.querySelector('[data-map-frame]')
    expect(frame!.getAttribute('style')).toContain('aspect-ratio')
  })
})
