/**
 * Halaman Papan Informasi customer (`/info` dan `/info/$itemId`).
 *
 * Yang diuji adalah perilaku rakitan: pemilihan otomatis di layar lebar,
 * tidak adanya loop navigasi untuk id yang tidak dikenal, panel baca yang tetap
 * tampil walau penyaring menyembunyikannya, dan dua layar terpisah di ponsel.
 */
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { fetchInfoBoard, markInfoRead } from '@/lib/api/endpoints'
import type { InfoBoard, InfoItem } from '@/lib/api/types'
import { InfoPage } from './page'
import type { InfoSearch } from './lib'

const state = vi.hoisted(() => ({ desktop: true }))

vi.mock('@/hooks/use-media-query', () => ({
  useIsDesktop: () => state.desktop,
}))

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchInfoBoard: vi.fn(),
    markInfoRead: vi.fn(),
  }
})

vi.mock('@/context/page-title-provider', () => ({
  useSetPageTitle: () => undefined,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search,
    children,
    replace: _replace,
    ...rest
  }: {
    to: string
    params?: Record<string, string>
    search?: Record<string, unknown>
    replace?: boolean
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

function makeItem(
  partial: Partial<InfoItem> & Pick<InfoItem, 'id'>
): InfoItem {
  return {
    kind: 'ANNOUNCEMENT',
    title: `Info ${partial.id}`,
    body: 'Isi informasi.',
    warehouseName: null,
    isPinned: false,
    publishedAt: '2026-12-15T08:00:00.000Z',
    expiresAt: null,
    steps: [],
    read: true,
    ...partial,
  }
}

const board: InfoBoard = {
  operatingHours: { open: '08:00', close: '17:00' },
  items: [
    makeItem({ id: 'ann', kind: 'ANNOUNCEMENT', title: 'Pengumuman gudang' }),
    makeItem({ id: 'guide', kind: 'GUIDE', title: 'Panduan pemakaian' }),
  ],
}

function renderPage(props: {
  activeId?: string
  search?: InfoSearch
  onNavigate?: (id: string) => void
  onSearchChange?: (next: InfoSearch) => void
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <InfoPage
        activeId={props.activeId}
        search={props.search ?? {}}
        onNavigate={props.onNavigate ?? vi.fn()}
        onSearchChange={props.onSearchChange ?? vi.fn()}
      />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  state.desktop = true
  boardMock.mockReset()
  boardMock.mockResolvedValue(board)
  vi.mocked(markInfoRead).mockReset()
  vi.mocked(markInfoRead).mockResolvedValue(undefined as never)
})

describe('halaman Papan Informasi', () => {
  it('di layar lebar tanpa id memilih item pertama yang lolos penyaring, sekali saja', async () => {
    const onNavigate = vi.fn()
    const screen = await renderPage({ onNavigate })

    await expect
      .element(screen.getByText('Pengumuman gudang'))
      .toBeVisible()
    await vi.waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1)
    })
    expect(onNavigate).toHaveBeenCalledWith('ann')
  })

  it('pemilihan otomatis mengikuti saringan yang aktif', async () => {
    const onNavigate = vi.fn()
    await renderPage({
      search: { jenis: 'guide' },
      onNavigate,
    })

    await vi.waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('guide')
    })
  })

  it('id yang tidak ada di papan tidak memicu navigasi berulang', async () => {
    const onNavigate = vi.fn()
    const screen = await renderPage({ activeId: 'hilang', onNavigate })

    await expect
      .element(screen.getByText('Informasi tidak ditemukan'))
      .toBeVisible()
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('penyaring yang menyembunyikan item aktif tidak mencabut bacaannya', async () => {
    const screen = await renderPage({
      activeId: 'ann',
      search: { jenis: 'guide' },
    })

    // Daftar hanya berisi panduan yang cocok, tetapi bacaan tetap pengumuman.
    await expect
      .element(screen.getByRole('heading', { name: 'Pengumuman gudang' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: /Panduan pemakaian/ }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: /Pengumuman gudang/ }))
      .not.toBeInTheDocument()
  })

  it('di ponsel dengan id hanya bacaan yang tampil, dengan tautan kembali ke daftar', async () => {
    state.desktop = false
    const screen = await renderPage({ activeId: 'guide' })

    await expect.element(screen.getByRole('heading', { name: 'Panduan pemakaian' })).toBeVisible()
    await expect
      .element(screen.getByRole('region', { name: 'Daftar informasi' }))
      .not.toBeInTheDocument()

    const back = screen.getByRole('link', { name: /Papan informasi/ })
    await expect.element(back).toHaveAttribute('href', '/info')
  })

  it('di ponsel tanpa id hanya daftar yang tampil', async () => {
    state.desktop = false
    const screen = await renderPage({})

    await expect.element(screen.getByRole('heading', { name: 'Papan informasi' })).toBeVisible()
    await expect
      .element(screen.getByRole('region', { name: 'Bacaan' }))
      .not.toBeInTheDocument()
  })
})
