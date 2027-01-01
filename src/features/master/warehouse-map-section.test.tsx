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

/**
 * Gambar denah untuk tes.
 *
 * Sengaja gambar sungguhan (SVG berukuran tetap), bukan path 404: seluruh
 * hitungan koordinat editor diukur dari kotak GAMBAR, jadi gambar tanpa
 * dimensi berarti kanvas setinggi nol dan tidak ada yang bisa diklik —
 * persis seperti denah yang gagal dimuat di peramban.
 */
const MAP_IMAGE =
  'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22600%22></svg>'

function makeMap(
  overrides: Partial<WarehouseMapEditor> = {}
): WarehouseMapEditor {
  return {
    mapImageUrl: MAP_IMAGE,
    mapPointsStale: false,
    mapPinScale: 100,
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

  it('menambah zona dengan memilih alat Zona lalu mengklik denah', async () => {
    const onSaveAnnotations = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onSaveAnnotations={onSaveAnnotations}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Zona' }))
    await userEvent.click(screen.getByTestId('map-canvas'))
    // Tidak ada tombol Simpan lagi: perubahan tersimpan sendiri setelah jeda.
    await vi.waitFor(() => expect(onSaveAnnotations).toHaveBeenCalledTimes(1))
    const saved = onSaveAnnotations.mock.calls[0]![0] as MapAnnotation[]
    expect(saved).toHaveLength(1)
    expect(saved[0]!.type).toBe('zone')
  })

  it('mengurungkan penambahan sebelum tersimpan otomatis', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Zona' }))
    await userEvent.click(screen.getByTestId('map-canvas'))
    expect(
      screen.getByText('Menyimpan otomatis…').elements().length
    ).toBe(1)
    await userEvent.click(screen.getByRole('button', { name: 'Urungkan' }))
    expect(screen.getByText('Tersimpan otomatis').elements().length).toBe(1)
  })

  /**
   * Alat eksplisit ada justru karena klik kanvas kosong dulu punya dua arti:
   * "batalkan pilihan" dan "taruh dock di sini". Yang menang adalah dock yang
   * sedang terpilih, sehingga Admin yang bermaksud membatalkan pilihan
   * diam-diam memindahkan dock.
   */
  it('alat Pilih tidak memindahkan dock yang sedang dipilih', async () => {
    const onPlace = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onPlace={onPlace}
      />
    )
    await userEvent.click(screen.getByTestId('dock-option-1'))
    await userEvent.click(screen.getByTestId('map-canvas'))
    expect(onPlace).not.toHaveBeenCalled()
  })

  it('alat Pin menaruh dock yang dipilih di titik yang diklik', async () => {
    const onPlace = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onPlace={onPlace}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Pin dock' }))
    await userEvent.click(screen.getByTestId('dock-option-1'))
    await userEvent.click(screen.getByTestId('map-canvas'))
    expect(onPlace).toHaveBeenCalledTimes(1)
    expect(onPlace.mock.calls[0]![0]).toBe(1)
  })

  /**
   * Kotak X/Y dulu memanggil `onPlace` pada setiap ketikan, jadi mengetik "95"
   * mengirim 9 lalu 95. Di koneksi lambat balasan bisa datang tidak berurutan
   * dan titik berakhir di tempat yang salah.
   */
  it('kotak posisi X mengirim satu permintaan setelah selesai diketik', async () => {
    const onPlace = vi.fn()
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={makeMap()}
        onPlace={onPlace}
      />
    )
    await userEvent.click(screen.getByTestId('dock-option-1'))
    const input = screen.getByLabelText('Posisi X (%)')
    await userEvent.clear(input)
    await userEvent.type(input, '95')
    expect(onPlace).not.toHaveBeenCalled()
    await userEvent.tab()
    expect(onPlace).toHaveBeenCalledTimes(1)
    expect(onPlace.mock.calls[0]![1]).toMatchObject({ x: 0.95 })
  })

  it('menampilkan status tersimpan otomatis saat tidak ada perubahan', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    expect(screen.getByText('Tersimpan otomatis').elements().length).toBe(1)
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
    await userEvent.click(screen.getByRole('button', { name: 'Zona' }))
    await userEvent.click(screen.getByTestId('map-canvas'))
    await userEvent.click(screen.getByRole('button', { name: 'Merah' }))
    await vi.waitFor(() => expect(onSaveAnnotations).toHaveBeenCalled())

    const calls = onSaveAnnotations.mock.calls
    const saved = calls[calls.length - 1]![0] as MapAnnotation[]
    expect(saved[0]).toMatchObject({ type: 'zone', color: 'red' })
  })

  /**
   * Ukuran teks denah memakai `cqw`, yang hanya berarti bila ada wadah
   * `container-type: inline-size` di atasnya. Tanpa wadah, `cqw` jatuh ke
   * ukuran viewport: teks tidak menyusut saat kolom kanvas sempit, sehingga
   * label menutupi denah di layar kecil dan tampak kecil di layar lebar.
   *
   * Yang diuji adalah perilakunya, bukan CSS-nya: lebar denah dua kali lipat
   * harus membuat teks lebih besar.
   */
  it('ukuran teks mengikuti lebar denah, bukan lebar jendela', async () => {
    const withLabel = makeMap({
      annotations: [
        { type: 'text', id: 't1', x: 0.5, y: 0.5, text: 'Pintu', size: 'md' },
      ],
    })

    async function fontSizeAt(width: number) {
      const screen = await render(
        <div style={{ width }}>
          <WarehouseMapSection warehouses={warehouses} map={withLabel} />
        </div>
      )
      const element = screen.container.querySelector(
        '[data-map-label]'
      ) as HTMLElement
      return Number.parseFloat(getComputedStyle(element).fontSize)
    }

    const narrow = await fontSizeAt(700)
    const wide = await fontSizeAt(1400)

    expect(wide).toBeGreaterThan(narrow)
  })

  /**
   * Teks denah punya DUA lapisan di editor: `MapScene` yang menggambar label
   * (putih di atas latar gelap) dan `AnnotationHitLayer` yang menangkap pointer.
   *
   * Kotak sasaran harus seukuran label yang terlihat — kalau tidak, label
   * pendek mendapat area tak terlihat dua kali lebih besar dan tepi label
   * panjang justru tidak bisa dipegang. Ukuran itu dicapai dengan menulis teks
   * yang sama tanpa tinta, jadi yang diuji di sini: teks itu muncul dua kali di
   * DOM tetapi hanya SATU yang berwarna.
   */
  it('kotak sasaran label seukuran labelnya, tetapi tanpa tinta', async () => {
    const withLabel = makeMap({
      annotations: [
        { type: 'text', id: 't1', x: 0.5, y: 0.5, text: 'Pintu', size: 'md' },
      ],
    })

    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={withLabel} />
    )

    const visible = screen.container.querySelectorAll('[data-map-label]')
    expect(visible).toHaveLength(1)

    const hit = screen.container.querySelector(
      '[data-annotation="t1"]'
    ) as HTMLElement
    expect(hit).not.toBeNull()
    expect(hit.textContent).toBe('Pintu')
    // Transparan, jadi tidak ada huruf kedua yang terlihat di atas denah.
    expect(getComputedStyle(hit).color).toBe('rgba(0, 0, 0, 0)')
  })

  /**
   * Roda mouse memperbesar/memperkecil denah.
   *
   * Tanpa ini, memperbesar hanya bisa lewat tombol, dan Admin yang sedang
   * memeriksa satu sudut denah harus memindahkan tangan ke tombol lalu
   * menyeret pandangan kembali ke tempat yang tadi.
   *
   * Ukuran bingkai diisi manual karena di lingkungan tes gambar denah tidak
   * pernah termuat, sehingga bingkainya setinggi nol dan handler menolak
   * bekerja — persis seperti kanvas yang belum selesai ditata di peramban.
   */
  function laidOut(canvas: HTMLElement) {
    canvas.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        toJSON: () => ({}),
      }) as DOMRect
  }

  it('roda mouse memperbesar denah tanpa perlu menahan Ctrl', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    const canvas = screen.getByTestId('map-canvas').element() as HTMLElement
    laidOut(canvas)
    expect(canvas.dataset.zoom).toBe('1')

    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -100,
        bubbles: true,
        cancelable: true,
      })
    )

    // Peristiwa roda bukan dari `userEvent`, jadi React menjadwalkan render di
    // microtask berikutnya. `waitFor` menunggu sampai atributnya benar-benar
    // berubah; jeda tetap satu putaran ternyata tidak cukup di React 19.
    await vi.waitFor(() => expect(canvas.dataset.zoom).toBe('1.25'))
  })

  /**
   * Di batas zoom, gulir harus diteruskan ke halaman.
   *
   * Kalau tidak, Admin yang ingin menggulir melewati denah terjebak di atasnya:
   * roda diputar, denah tidak berubah (sudah paling kecil), dan halaman tidak
   * bergerak — terlihat seperti halaman yang rusak.
   */
  it('gulir ke bawah di zoom minimum tidak mengunci halaman', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    const canvas = screen.getByTestId('map-canvas').element() as HTMLElement
    laidOut(canvas)

    const event = new WheelEvent('wheel', {
      deltaY: 100,
      bubbles: true,
      cancelable: true,
    })
    canvas.dispatchEvent(event)

    expect(canvas.dataset.zoom).toBe('1')
    expect(event.defaultPrevented).toBe(false)
  })

  it('gulir yang benar-benar memperbesar tidak ikut menggulir halaman', async () => {
    const screen = await render(
      <WarehouseMapSection warehouses={warehouses} map={makeMap()} />
    )
    const canvas = screen.getByTestId('map-canvas').element() as HTMLElement
    laidOut(canvas)

    const event = new WheelEvent('wheel', {
      deltaY: -100,
      bubbles: true,
      cancelable: true,
    })
    canvas.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  /**
   * Tombol Delete menghapus elemen yang sedang dipilih.
   *
   * Yang diuji adalah janji ke Admin: setelah mengklik satu elemen, ia tidak
   * perlu memindahkan tangan ke panel Properti hanya untuk menghapusnya.
   * Penghapusan tetap masuk riwayat, jadi "Urungkan" harus bisa memulihkannya.
   */
  it('menghapus elemen terpilih dengan tombol Delete', async () => {
    const onSaveAnnotations = vi.fn()
    const map = makeMap({
      annotations: [
        { type: 'text', id: 't1', x: 0.5, y: 0.5, text: 'Pintu', size: 'md' },
      ],
    })
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={map}
        onSaveAnnotations={onSaveAnnotations}
      />
    )

    // Diklik lewat kotak sasaran kanvas; daftar lapisan punya tombol bernama
    // sama, jadi pencarian berdasarkan nama saja ambigu.
    const hit = screen.container.querySelector(
      '[data-annotation="t1"]'
    ) as HTMLElement
    await userEvent.click(hit)
    await userEvent.keyboard('{Delete}')

    expect(
      screen.container.querySelector('[data-annotation="t1"]')
    ).toBeNull()

    await vi.waitFor(() =>
      expect(onSaveAnnotations).toHaveBeenCalled()
    )
    const calls = onSaveAnnotations.mock.calls
    expect(calls[calls.length - 1]![0]).toHaveLength(0)
  })

  /**
   * Delete di dalam kolom teks harus menghapus huruf, bukan elemennya.
   *
   * Kolom "Ubah teks" hanya muncul saat label terpilih — persis keadaan yang
   * membuat penghapusan lewat papan ketik aktif. Tanpa pengecualian ini,
   * Admin yang hendak menghapus satu huruf kehilangan seluruh labelnya.
   */
  it('tidak menghapus elemen saat Delete ditekan di kolom teks', async () => {
    const onSaveAnnotations = vi.fn()
    const map = makeMap({
      annotations: [
        { type: 'text', id: 't1', x: 0.5, y: 0.5, text: 'Pintu', size: 'md' },
      ],
    })
    const screen = await render(
      <WarehouseMapSection
        warehouses={warehouses}
        map={map}
        onSaveAnnotations={onSaveAnnotations}
      />
    )

    const hit = screen.container.querySelector(
      '[data-annotation="t1"]'
    ) as HTMLElement
    await userEvent.click(hit)
    await userEvent.click(screen.getByLabelText('Ubah teks'))
    await userEvent.keyboard('{Delete}')

    expect(
      screen.container.querySelector('[data-annotation="t1"]')
    ).not.toBeNull()
  })
})
