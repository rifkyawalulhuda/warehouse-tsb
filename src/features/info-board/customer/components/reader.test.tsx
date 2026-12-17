/**
 * Kolom bacaan Papan Informasi.
 *
 * Penandaan baca terjadi setelah artikel benar-benar berada di layar; item
 * yang sudah terbaca tidak dikirim ulang. Isi teks mempertahankan baris baru,
 * langkah tampil bernomor dengan gambar dan video, dan tautan "Berikutnya"
 * membawa id beserta penyaring yang sedang aktif.
 */
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { InfoItem } from '@/lib/api/types'
import { InfoReader } from './reader'

const markInfoRead = vi.fn()

vi.mock('@/lib/api/endpoints', () => ({
  markInfoRead: (...args: unknown[]) => markInfoRead(...args),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search: _search,
    replace: _replace,
    children,
    ...rest
  }: {
    to: string
    params?: { itemId?: string }
    search?: unknown
    replace?: boolean
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to.replace('$itemId', params?.itemId ?? '')} {...rest}>
      {children}
    </a>
  ),
}))

function item(overrides: Partial<InfoItem> = {}): InfoItem {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'ANNOUNCEMENT',
    title: 'Judul informasi',
    body: 'Isi informasi',
    warehouseName: null,
    isPinned: false,
    publishedAt: '2026-12-01T08:00:00.000Z',
    expiresAt: null,
    steps: [],
    read: false,
    ...overrides,
  }
}

function mockRect(rect: Partial<DOMRect>): DOMRect {
  return {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    toJSON: () => ({}),
    ...rect,
  } as DOMRect
}

function renderReader(node: InfoItem, nextItem?: InfoItem) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <InfoReader item={node} nextItem={nextItem} search={{ jenis: 'guide' }} />
    </QueryClientProvider>
  )
}

describe('Pembaca informasi', () => {
  beforeEach(() => {
    markInfoRead.mockReset()
    markInfoRead.mockResolvedValue(undefined)
    Object.defineProperty(window, 'innerHeight', {
      value: 844,
      configurable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('menandai terbaca saat artikel terlihat di layar, sekali saja', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      mockRect({ top: 120, bottom: 620, height: 500, width: 360 })
    )
    await renderReader(item())

    await vi.waitFor(() => expect(markInfoRead).toHaveBeenCalledTimes(1))
    expect(markInfoRead).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111'
    )
  })

  it('tidak menandai selama artikel belum masuk layar, lalu menandai saat tergulir masuk', async () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(
        mockRect({ top: 2000, bottom: 2600, height: 600, width: 360 })
      )
    await renderReader(item())

    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(markInfoRead).not.toHaveBeenCalled()

    rect.mockReturnValue(
      mockRect({ top: 200, bottom: 700, height: 500, width: 360 })
    )
    window.dispatchEvent(new Event('scroll'))
    await vi.waitFor(() => expect(markInfoRead).toHaveBeenCalledTimes(1))
  })

  it('tidak menandai ulang item yang sudah terbaca', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      mockRect({ top: 120, bottom: 620, height: 500, width: 360 })
    )
    await renderReader(item({ read: true }))

    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(markInfoRead).not.toHaveBeenCalled()
  })

  it('menampilkan isi, langkah bergambar, dan tautan video', async () => {
    const screen = await renderReader(
      item({
        kind: 'GUIDE',
        title: 'Cara memesan',
        body: 'Baris satu\nBaris dua',
        read: true,
        steps: [
          {
            id: 'step-1',
            sortOrder: 0,
            title: 'Siapkan dokumen',
            body: 'KTP dan surat jalan',
            imageUrl: '/api/uploads/info-abc.png',
            videoUrl: 'https://youtu.be/demo',
          },
        ],
      })
    )

    await expect
      .element(screen.getByRole('heading', { name: 'Cara memesan' }))
      .toBeVisible()
    const body = screen.getByText(/Baris satu/)
    await expect.element(body).toBeVisible()
    expect(body.element().className).toContain('whitespace-pre-line')
    expect(body.element().textContent).toBe('Baris satu\nBaris dua')

    await expect
      .element(screen.getByAltText('Siapkan dokumen'))
      .toHaveAttribute('src', '/api/uploads/info-abc.png')

    const video = screen.getByRole('link', { name: /Buka video/ })
    await expect.element(video).toHaveAttribute('href', 'https://youtu.be/demo')
    await expect.element(video).toHaveAttribute('target', '_blank')
    expect(video.element().getAttribute('rel')).toContain('noopener')
  })

  it('menampilkan tautan kembali ke daftar tersaring dan "Berikutnya" ke item berikut', async () => {
    const screen = await renderReader(item({ read: true }), item({ id: 'dua', title: 'Info kedua', read: true }))

    await expect
      .element(screen.getByRole('heading', { name: 'Judul informasi' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: /Papan informasi/ }))
      .toHaveAttribute('href', '/info')
    await expect
      .element(screen.getByRole('link', { name: /Berikutnya/ }))
      .toHaveAttribute('href', '/info/dua')
  })
})
