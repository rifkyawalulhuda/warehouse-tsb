import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import type { MapAnnotation } from '@/lib/map-annotations'
import { MapScene } from './map-scene'

/**
 * Renderer anotasi denah.
 *
 * Yang diuji adalah janji yang, kalau dilanggar, membuat denah berbohong
 * tentang ruangan: zona harus berada di posisi ternormalisasinya, dan zona
 * harus punya nama yang terbaca pembaca layar — tanpa nama, seluruh lapisan
 * ini hanya kotak berwarna yang tidak berarti apa pun bagi yang tidak melihat.
 */
const zone: MapAnnotation = {
  type: 'zone',
  id: 'z1',
  kind: 'LOADING',
  x: 0.25,
  y: 0.5,
  w: 0.2,
  h: 0.1,
}

const label: MapAnnotation = {
  type: 'text',
  id: 't1',
  x: 0.5,
  y: 0.5,
  text: 'Pintu masuk',
  size: 'md',
}

describe('MapScene', () => {
  it('tidak merender apa pun bila tidak ada anotasi', async () => {
    const screen = await render(<MapScene annotations={[]} />)
    expect(screen.container.querySelector('[data-map-scene]')).toBeNull()
  })

  it('menaruh zona sesuai koordinat ternormalisasi', async () => {
    const screen = await render(<MapScene annotations={[zone]} />)
    const element = screen.container.querySelector(
      '[data-map-zone="LOADING"]'
    ) as HTMLElement
    expect(element).not.toBeNull()
    expect(element.style.left).toBe('25%')
    expect(element.style.top).toBe('50%')
    expect(element.style.width).toBe('20%')
    expect(element.style.height).toBe('10%')
  })

  it('memberi nama zona yang bisa dibaca pembaca layar', async () => {
    const screen = await render(<MapScene annotations={[zone]} />)
    expect(
      screen.getByRole('img', { name: 'Area Muat' }).elements()
    ).toHaveLength(1)
  })

  it('merender teks apa adanya', async () => {
    const screen = await render(<MapScene annotations={[label]} />)
    expect(screen.getByText('Pintu masuk').elements()).toHaveLength(1)
  })

  it('menjaga lapisan anotasi tidak menangkap klik', async () => {
    const screen = await render(<MapScene annotations={[zone]} />)
    const layer = screen.container.querySelector(
      '[data-map-scene]'
    ) as HTMLElement
    // Penanda dock ada di lapisan lain dan harus tetap bisa diklik.
    expect(layer.className).toContain('pointer-events-none')
  })

  /**
   * `cqw` tanpa container terdekat diukur terhadap VIEWPORT, bukan denah.
   * Denah yang menyusut di ponsel lalu tetap memakai teks seukuran layar
   * lebar, sehingga label menutupi peta. Yang diuji adalah syaratnya, bukan
   * angkanya: lapisan ini harus menjadi container query untuk dirinya sendiri,
   * karena layar pemakainya berbeda-beda dan satu di antaranya (editor Admin)
   * dulu tidak menyediakan container.
   */
  it('menjadi container query untuk ukuran teksnya sendiri', async () => {
    const screen = await render(<MapScene annotations={[label]} />)
    const layer = screen.container.querySelector(
      '[data-map-scene]'
    ) as HTMLElement
    expect(getComputedStyle(layer).containerType).toBe('inline-size')
  })

  it('memakai warna bawaan jenis zona bila Admin belum memilih', async () => {
    const screen = await render(<MapScene annotations={[zone]} />)
    const element = screen.container.querySelector(
      '[data-map-zone="LOADING"]'
    ) as HTMLElement
    // LOADING bawaannya hijau; kalau ini berubah, denah lama ikut berubah
    // warna tanpa ada yang memintanya.
    expect(element.style.borderColor).toBe('rgb(4, 120, 87)')
  })

  it('memakai warna pilihan Admin, bukan warna jenis zona', async () => {
    const screen = await render(
      <MapScene annotations={[{ ...zone, color: 'red' }]} />
    )
    const element = screen.container.querySelector(
      '[data-map-zone="LOADING"]'
    ) as HTMLElement
    expect(element.style.borderColor).toBe('rgb(185, 28, 28)')
  })
})
