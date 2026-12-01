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

/**
 * Penanda yang dipilih harus TERLIHAT dipilih.
 *
 * Sebelum diperbaiki, `pressed` hanya memberi `scale-110` dan `z-20`. Di layar
 * sempit itu satu-satunya umpan balik yang ada, karena panel detail
 * disembunyikan di bawah `xl` — mengklik pin di tablet nyaris tidak mengubah
 * apa pun di layar.
 *
 * Warna status TIDAK boleh ikut berubah saat dipilih. Pin "terisi" yang
 * berubah warna saat diklik akan terbaca sebagai "kosong", dan operator yang
 * sedang mencari dock bebas akan menuju dock yang sedang dipakai. Karena itu
 * sorotan seleksi dipasang sebagai cincin di luar pin, bukan sebagai isian.
 */
describe('MapMarker: penanda terpilih', () => {
  const selectedMarker = (pressed: boolean) => (
    <MapMarker
      x={0.5}
      y={0.5}
      label='A1'
      ariaLabel='A1'
      tone='occupied'
      pressed={pressed}
      onClick={() => {}}
    />
  )

  it('menandai dirinya terpilih untuk pembaca layar dan untuk tes', async () => {
    const screen = await render(selectedMarker(true))

    const button = screen.getByLabelText('A1').element()
    expect(button.getAttribute('data-selected')).toBe('true')
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('tidak terlihat terpilih saat tidak dipilih', async () => {
    const screen = await render(selectedMarker(false))

    const button = screen.getByLabelText('A1').element()
    expect(button.getAttribute('data-selected')).toBe('false')
    const pill = button.firstElementChild as HTMLElement
    expect(pill.classList.contains('outline-primary')).toBe(false)
  })

  it('memberi sorotan berwarna saat dipilih', async () => {
    const screen = await render(selectedMarker(true))

    const button = screen.getByLabelText('A1').element()
    // Sorotan dipasang di pil label, bukan di area sentuh 44px: kalau di area
    // sentuh, cincinnya melayang jauh dari label pada layar lebar.
    const pill = button.firstElementChild as HTMLElement
    expect(pill.classList.contains('outline-primary')).toBe(true)
  })

  it('tidak mengubah warna status pin saat dipilih', async () => {
    // Pin `occupied` memakai `bg-primary`. Kalau seleksi menimpanya, dock yang
    // sedang dipakai berubah rupa jadi seperti dock kosong.
    const screen = await render(selectedMarker(true))

    const button = screen.getByLabelText('A1').element()
    const pill = button.firstElementChild as HTMLElement
    expect(pill.className).toContain('bg-primary')
  })
})
