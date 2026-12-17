/**
 * Kartu Papan Informasi di Beranda customer.
 *
 * Sejak papan menjadi halaman `/info`, kartu ini hanya pintu masuk: tiga baris
 * teratas menaut ke bacaannya, dan "Lihat semua" menaut ke daftar penuh. Tes
 * memastikan kartu tidak lagi membuka laci dan pemotongan tiga baris tetap
 * berlaku.
 */
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { fetchInfoBoard } from '@/lib/api/endpoints'
import type { InfoBoard, InfoItem } from '@/lib/api/types'
import { InfoCard } from './components/info-card'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchInfoBoard: vi.fn(),
  }
})

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search,
    children,
    ...rest
  }: {
    to: string
    params?: Record<string, string>
    search?: Record<string, unknown>
    children: ReactNode
  }) => {
    const path = to.replace(
      /\$([a-zA-Z]+)/g,
      (_, key: string) => params?.[key] ?? ''
    )
    const query = search
      ? Object.entries(search)
          .filter(([, value]) => value !== undefined && value !== '')
          .map(([key, value]) => `${key}=${String(value)}`)
          .join('&')
      : ''
    return (
      <a href={query ? `${path}?${query}` : path} {...rest}>
        {children}
      </a>
    )
  },
}))

const boardMock = vi.mocked(fetchInfoBoard)

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function makeItem(
  partial: Partial<InfoItem> & Pick<InfoItem, 'id'>
): InfoItem {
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

function makeBoard(items: InfoItem[]): InfoBoard {
  return { operatingHours: { open: '08:00', close: '17:00' }, items }
}

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <InfoCard />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  boardMock.mockReset()
})

describe('kartu Papan Informasi', () => {
  it('memotong daftar menjadi tiga baris dan menyediakan tautan ke daftar penuh', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'a', title: 'Pengumuman A' }),
        makeItem({ id: 'b', title: 'Pengumuman B' }),
        makeItem({ id: 'c', title: 'Pengumuman C' }),
        makeItem({ id: 'd', title: 'Pengumuman D' }),
      ])
    )

    const screen = await renderCard()

    await expect.element(screen.getByText('Pengumuman A')).toBeVisible()
    await expect.element(screen.getByText('Pengumuman C')).toBeVisible()
    await expect
      .element(screen.getByText('Pengumuman D'))
      .not.toBeInTheDocument()

    const all = screen.getByRole('link', { name: /Lihat semua/i })
    await expect.element(all).toHaveAttribute('href', '/info')
  })

  it('menaut tiap baris ke halaman bacaannya, bukan membuka laci', async () => {
    boardMock.mockResolvedValue(
      makeBoard([makeItem({ id: 'item-1', title: 'Ada perubahan jam' })])
    )

    const screen = await renderCard()

    const row = screen.getByRole('link', { name: /Ada perubahan jam/ })
    await expect.element(row).toHaveAttribute('href', '/info/item-1')
    await expect
      .element(screen.getByRole('dialog'))
      .not.toBeInTheDocument()
  })

  it('menampilkan jumlah pengumuman belum dibaca di kepala kartu', async () => {
    boardMock.mockResolvedValue(
      makeBoard([
        makeItem({ id: 'a', kind: 'ANNOUNCEMENT', read: false }),
        makeItem({ id: 'b', kind: 'ANNOUNCEMENT', read: false }),
        makeItem({ id: 'c', kind: 'GUIDE', read: false }),
      ])
    )

    const screen = await renderCard()

    await expect.element(screen.getByText('2 baru')).toBeVisible()
  })

  it('tidak menampilkan hitungan baru saat semuanya sudah dibaca', async () => {
    boardMock.mockResolvedValue(
      makeBoard([makeItem({ id: 'a', kind: 'ANNOUNCEMENT', read: true })])
    )

    const screen = await renderCard()

    await expect.element(screen.getByText('Info a')).toBeVisible()
    await expect
      .element(screen.getByText(/baru/))
      .not.toBeInTheDocument()
  })

  it('mengatakan papan kosong dan tidak menampilkan tautan Lihat semua', async () => {
    boardMock.mockResolvedValue(makeBoard([]))

    const screen = await renderCard()

    await expect.element(screen.getByText('Belum ada informasi dari gudang.')).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: /Lihat semua/i }))
      .not.toBeInTheDocument()
  })
})
