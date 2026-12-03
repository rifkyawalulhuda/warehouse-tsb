/**
 * Kartu papan informasi di Beranda customer dan sheet bacanya.
 *
 * Dua hal diuji berpasangan di sini karena satu bergantung pada yang lain:
 * kartu memotong daftar menjadi tiga, dan sheet yang dibuka dari kartu
 * menandai baca. Kesalahan yang paling ingin dicegat adalah penandaan item
 * yang tidak pernah terlihat — item di bawah lipatan sheet terbuka.
 */
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
// Gaya Tailwind dimuat eksplisit: sheet baru terpotong dengan benar sebagai
// `fixed inset-y-0 h-full` setelah satuan/kelasnya ada. Tanpa ini sheet
// memanjang setinggi seluruh isi dan tes visibilitas tidak menguji apa pun.
import '@/styles/index.css'
import { fetchInfoBoard, markInfoRead } from '@/lib/api/endpoints'
import type { InfoBoard, InfoItem } from '@/lib/api/types'
import { InfoCard, sortInfoItems } from './components/info-card'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchInfoBoard: vi.fn(),
    markInfoRead: vi.fn(),
  }
})

const boardMock = vi.mocked(fetchInfoBoard)
const readMock = vi.mocked(markInfoRead)

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function makeItem(partial: Partial<InfoItem> & Pick<InfoItem, 'id'>): InfoItem {
  return {
    kind: 'ANNOUNCEMENT',
    title: `Info ${partial.id}`,
    body: 'Isi informasi.',
    warehouseName: null,
    isPinned: false,
    publishedAt: hoursFromNow(-1),
    expiresAt: null,
    steps: [],
    read: true,
    ...partial,
  }
}

function makeBoard(
  items: InfoItem[],
  operatingHours = { open: '08:00', close: '17:00' }
): InfoBoard {
  return { operatingHours, items }
}

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const ui: ReactNode = (
    <QueryClientProvider client={queryClient}>
      <InfoCard />
    </QueryClientProvider>
  )

  return render(ui)
}

/**
 * Mengetuk kartu memasang overlay sheet di atasnya. Klik sintetis Playwright
 * di atas tombol yang tertutup tetap "menekan" tombol tanpa memicunya, dan
 * penekanan yang menggantung membuat Esc tidak terbaca Radix. Menggerakkan
 * tetikus setelahnya membatalkan penekanan itu.
 */
async function cancelPendingPress() {
  await userEvent.hover(document.body)
}

beforeEach(() => {
  boardMock.mockReset()
  readMock.mockReset()
  readMock.mockResolvedValue(undefined)
})

describe('kartu papan informasi', () => {
  it('menampilkan jam operasional dan paling banyak tiga item dengan "Lihat semua"', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'a', title: 'Dock 3 perbaikan' }),
        makeItem({ id: 'b', kind: 'HOURS', title: 'Kantor tutup' }),
        makeItem({ id: 'c', kind: 'GUIDE', title: 'Cara check-in' }),
        makeItem({ id: 'd', title: 'Item keempat' }),
      ])
    )

    const screen = await renderCard()

    await expect
      .element(screen.getByText('Jam operasional 08:00–17:00'))
      .toBeVisible()
    await expect.element(screen.getByText('Dock 3 perbaikan')).toBeVisible()
    await expect.element(screen.getByText('Kantor tutup')).toBeVisible()
    await expect.element(screen.getByText('Cara check-in')).toBeVisible()
    // Item keempat hanya ada di sheet, bukan di kartu.
    await expect
      .element(screen.getByText('Item keempat'))
      .not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Lihat semua' }))
      .toBeVisible()
  })

  it('tidak menampilkan "Lihat semua" untuk tiga item atau kurang', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'a' }),
        makeItem({ id: 'b' }),
        makeItem({ id: 'c' }),
      ])
    )

    const screen = await renderCard()

    await expect.element(screen.getByText('Info a')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Lihat semua' }))
      .not.toBeInTheDocument()
  })

  it('menampilkan jam dan kalimat kosong tanpa tautan sheet saat papan kosong', async () => {
    boardMock.mockResolvedValue(makeBoard([]))

    const screen = await renderCard()

    await expect
      .element(screen.getByText('Jam operasional 08:00–17:00'))
      .toBeVisible()
    await expect
      .element(screen.getByText('Belum ada informasi lain.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Lihat semua' }))
      .not.toBeInTheDocument()
  })

  it('menandai pengumuman yang belum dibaca dengan "Baru"', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'unread', title: 'Pengumuman baru', read: false }),
        makeItem({ id: 'guide', kind: 'GUIDE', title: 'Panduan', read: false }),
      ])
    )

    const screen = await renderCard()

    await expect.element(screen.getByText('Pengumuman baru')).toBeVisible()
    // Panduan tidak pernah berlabel "Baru" walau `read` kosong.
    expect(screen.getByTestId('info-new').elements()).toHaveLength(1)
  })

  it('menampilkan galat ringkas dengan "Coba lagi" tanpa meruntuhkan kartu', async () => {
    boardMock.mockRejectedValueOnce(new Error('down'))
    boardMock.mockResolvedValue(makeBoard([makeItem({ id: 'a' })]))

    const screen = await renderCard()

    await expect
      .element(screen.getByText('Informasi dari gudang gagal dimuat.'))
      .toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: /Coba lagi|Retry/i })
    )
    await expect.element(screen.getByText('Info a')).toBeVisible()
  })

  it('sheet mengurutkan pengumuman belum dibaca lebih dulu dalam jenisnya', async () => {
    // Server mengurutkan menurut sematkan/jenis/urutan/terbit. Dua pengumuman
    // di sini sudah dibaca dan belum dibaca; sheet menaruh yang belum dibaca
    // lebih dulu, tetapi jam kantor tetap setelah semua pengumuman. Isi
    // panjang supaya "Lihat semua" tetap terbaca di layar pendek.
    const long = 'Isi pengumuman. '.repeat(80)
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'read-first', title: 'Sudah dibaca A', read: true }),
        makeItem({
          id: 'unread-later',
          title: 'Belum dibaca B',
          read: false,
          body: long,
        }),
        makeItem({ id: 'hours', kind: 'HOURS', title: 'Jam kantor' }),
        makeItem({ id: 'guide-extra', kind: 'GUIDE', title: 'Panduan' }),
      ])
    )

    const screen = await renderCard()

    await userEvent.click(screen.getByRole('button', { name: 'Lihat semua' }))

    const headings = screen
      .getByRole('heading')
      .elements()
      .map((node) => node.textContent ?? '')
      .filter((text) =>
        ['Sudah dibaca A', 'Belum dibaca B', 'Jam kantor'].includes(text)
      )
    expect(headings).toEqual(['Belum dibaca B', 'Sudah dibaca A', 'Jam kantor'])
  })

  it('membuka pengumuman menandai baca sekali dan menghapus "Baru"', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'unread', title: 'Pengumuman baru', read: false }),
      ])
    )

    const screen = await renderCard()

    await userEvent.click(screen.getByRole('button', { name: /Pengumuman baru/ }))
    await cancelPendingPress()

    await vi.waitFor(() => expect(readMock).toHaveBeenCalledTimes(1))
    expect(readMock).toHaveBeenCalledWith('unread')

    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() =>
      expect(screen.getByTestId('info-new').elements()).toHaveLength(0)
    )
    // Menutup lalu membuka lagi tidak mengirim POST kedua untuk id yang sama.
    await userEvent.click(screen.getByRole('button', { name: /Pengumuman baru/ }))
    await cancelPendingPress()
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(readMock).toHaveBeenCalledTimes(1)
  })

  it('mengembalikan "Baru" bila penandaan baca gagal', async () => {
    readMock.mockRejectedValue(new Error('offline'))
    // Refetch setelah gagal masih menyatakan item belum dibaca.
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'unread', title: 'Pengumuman baru', read: false }),
      ])
    )

    const screen = await renderCard()

    await userEvent.click(screen.getByRole('button', { name: /Pengumuman baru/ }))
    await cancelPendingPress()

    await vi.waitFor(() => expect(readMock).toHaveBeenCalledTimes(1))
    // Satu di kartu, satu di sheet: keduanya kembali.
    await vi.waitFor(() =>
      expect(screen.getByTestId('info-new').elements()).toHaveLength(2)
    )
  })

  it('tidak menandai pengumuman di bawah lipatan sheet yang belum digulir', async () => {
    // Delapan pengumuman panjang. Yang pertama diketuk dari kartu; yang di
    // bawah lipatan tidak boleh dinyatakan dibaca hanya karena sheet terbuka.
    const items = Array.from({ length: 8 }, (_, index) =>
      makeItem({
        id: `p${index}`,
        title: `Pengumuman ${index}`,
        body: 'Isi pengumuman yang cukup panjang. '.repeat(40),
        read: false,
      })
    )
    boardMock.mockResolvedValue(makeBoard(items))

    const screen = await renderCard()

    await userEvent.click(screen.getByRole('button', { name: /Pengumuman 0/ }))
    await cancelPendingPress()

    await vi.waitFor(() => expect(readMock).toHaveBeenCalledTimes(1))
    expect(readMock).toHaveBeenCalledWith('p0')

    // Beri pengamat waktu membaca posisi akhir sebelum memastikan sisanya
    // tetap belum dibaca, lalu gulir mentok ke bawah: yang terlihat di sana
    // memang dibaca, tetapi bukan semuanya.
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(readMock).toHaveBeenCalledTimes(1)

    const scroller = document.querySelector('.overflow-y-auto') as HTMLElement
    scroller.scrollTop = scroller.scrollHeight
    await vi.waitFor(() =>
      expect(readMock.mock.calls.length).toBeGreaterThan(1)
    )
    expect(readMock.mock.calls.length).toBeLessThan(items.length)
    expect(readMock.mock.calls.map((call) => call[0])).not.toContain('p1')
  })

  it('tidak memanggil penandaan baca untuk panduan', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({
          id: 'guide',
          kind: 'GUIDE',
          title: 'Cara check-in',
          read: false,
          steps: [
            {
              id: 's1',
              title: 'Datang 10 menit awal',
              body: 'Tunjukkan QR.',
              imageUrl: null,
              videoUrl: null,
            },
          ],
        }),
      ])
    )

    const screen = await renderCard()

    await userEvent.click(screen.getByRole('button', { name: /Cara check-in/ }))
    await cancelPendingPress()

    await expect
      .element(screen.getByText('Datang 10 menit awal'))
      .toBeVisible()
    // Beri kesempatan observer berjalan sebelum memastikan tidak ada POST.
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(readMock).not.toHaveBeenCalled()
  })
})

describe('sortInfoItems', () => {
  it('mengembalikan daftar yang sama bila tidak ada pengumuman', () => {
    const items = [
      makeItem({ id: 'h', kind: 'HOURS' }),
      makeItem({ id: 'g', kind: 'GUIDE' }),
    ]
    expect(sortInfoItems(items)).toEqual(items)
  })

  it('mempertahankan urutan server bila kelompok pengumuman tidak bersambung', () => {
    const items = [
      makeItem({ id: 'p0', read: false }),
      makeItem({ id: 'h', kind: 'HOURS' }),
      makeItem({ id: 'p1', read: false }),
    ]
    expect(sortInfoItems(items).map((item) => item.id)).toEqual([
      'p0',
      'h',
      'p1',
    ])
  })

  it('memindahkan pengumuman belum dibaca ke depan kelompok, bukan ke depan papan', () => {
    const items = [
      makeItem({ id: 'h', kind: 'HOURS', read: true }),
      makeItem({ id: 'p-read', read: true }),
      makeItem({ id: 'p-unread', read: false }),
      makeItem({ id: 'g', kind: 'GUIDE', read: false }),
    ]
    expect(sortInfoItems(items).map((item) => item.id)).toEqual([
      'h',
      'p-unread',
      'p-read',
      'g',
    ])
  })
})
