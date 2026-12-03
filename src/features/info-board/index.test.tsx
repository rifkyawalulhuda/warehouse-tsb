import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import {
  fetchInfoItems,
  fetchWarehouses,
  updateInfoItem,
  uploadInfoImage,
} from '@/lib/api/endpoints'
import type { InfoItem, InfoItemInput } from '@/lib/api/types'
import { InfoBoardPage } from './index'
import { infoStatus, isoToLocalInput } from './shared'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchInfoItems: vi.fn(),
    fetchWarehouses: vi.fn(),
    createInfoItem: vi.fn(),
    updateInfoItem: vi.fn(),
    deleteInfoItem: vi.fn(),
    uploadInfoImage: vi.fn(),
  }
})

vi.mock('@/context/page-title-provider', () => ({
  useSetPageTitle: () => undefined,
}))

// Berkas gambar palsu tidak bisa didekode peramban; pengurangan ukuran diganti
// penerusan berkas supaya tes menguji alur unggah, bukan kanvas.
vi.mock('@/lib/image-downscale', () => ({
  downscaleImage: async (file: File) => file,
}))

const itemsMock = vi.mocked(fetchInfoItems)
const warehousesMock = vi.mocked(fetchWarehouses)
const updateMock = vi.mocked(updateInfoItem)
const uploadMock = vi.mocked(uploadInfoImage)

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function makeItem(partial: Partial<InfoItem> = {}): InfoItem {
  return {
    id: 'info-1',
    kind: 'ANNOUNCEMENT',
    title: 'Dock 3 perbaikan',
    body: 'Dock 3 tidak bisa dipakai.',
    warehouseId: null,
    warehouseName: null,
    sortOrder: 0,
    isPinned: false,
    isActive: true,
    publishedAt: hoursFromNow(-1),
    expiresAt: null,
    createdAt: hoursFromNow(-1),
    updatedAt: hoursFromNow(-1),
    steps: [],
    ...partial,
  }
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <InfoBoardPage />
    </QueryClientProvider>,
    {
      wrapper: ({ children }: { children: ReactNode }) => <>{children}</>,
    }
  )
}

beforeEach(() => {
  itemsMock.mockResolvedValue([])
  warehousesMock.mockResolvedValue([])
})

describe('infoStatus', () => {
  const now = Date.parse('2026-12-03T10:00:00.000Z')

  it('puts isActive first, then publish time, then expiry', () => {
    expect(
      infoStatus(
        {
          isActive: false,
          publishedAt: '2026-12-05T10:00:00.000Z',
          expiresAt: '2026-11-01T10:00:00.000Z',
        },
        now
      )
    ).toBe('inactive')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-12-05T10:00:00.000Z',
          expiresAt: null,
        },
        now
      )
    ).toBe('scheduled')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-11-05T10:00:00.000Z',
          expiresAt: '2026-12-03T10:00:00.000Z',
        },
        now
      )
    ).toBe('expired')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-11-05T10:00:00.000Z',
          expiresAt: '2026-12-03T10:00:01.000Z',
        },
        now
      )
    ).toBe('active')
  })
})

describe('papan informasi admin', () => {
  it('shows a scheduled item as "Terjadwal" and an expired one as "Kedaluwarsa"', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'future',
        title: 'Libur perawatan',
        publishedAt: hoursFromNow(24),
      }),
      makeItem({
        id: 'past',
        title: 'Dock 2 tutup',
        publishedAt: hoursFromNow(-48),
        expiresAt: hoursFromNow(-24),
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Terjadwal')).toBeVisible()
    await expect.element(screen.getByText('Kedaluwarsa')).toBeVisible()
    await expect.element(screen.getByText('Aktif')).not.toBeInTheDocument()
  })

  it('marks an inactive item as "Nonaktif" before any date rule', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'off',
        title: 'Draf pengumuman',
        isActive: false,
        publishedAt: hoursFromNow(24),
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Nonaktif')).toBeVisible()
    await expect.element(screen.getByText('Terjadwal')).not.toBeInTheDocument()
  })

  it('shows the warehouse name, or "Semua gudang" when global', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'now',
        title: 'Info gudang',
        warehouseName: 'Gudang Utama',
      }),
      makeItem({ id: 'all', title: 'Info semua' }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Aktif').first()).toBeVisible()
    await expect.element(screen.getByText('Gudang Utama')).toBeVisible()
    await expect.element(screen.getByText('Semua gudang')).toBeVisible()
  })

  it('opens the create dialog with the guide step editor', async () => {
    const screen = await renderPage()

    await screen
      .getByRole('button', { name: /Tambah informasi/i })
      .first()
      .click()
    await expect
      .element(screen.getByRole('heading', { name: 'Tambah informasi' }))
      .toBeVisible()

    // Ganti jenis ke Panduan lewat Select shadcn (radix memakai listbox).
    await screen.getByRole('combobox').first().click()
    await userEvent.click(screen.getByRole('option', { name: 'Panduan' }))

    await expect
      .element(screen.getByRole('button', { name: /Tambah langkah/i }))
      .toBeVisible()
  })

  it('does not flag a brand-new guide before the admin has typed', async () => {
    const screen = await renderPage()

    await screen
      .getByRole('button', { name: /Tambah informasi/i })
      .first()
      .click()
    await screen.getByRole('combobox').first().click()
    await userEvent.click(screen.getByRole('option', { name: 'Panduan' }))

    // Dialog baru dibuka: belum ada isian yang salah, jadi tidak boleh ada
    // peringatan merah yang menuduh admin belum mengisi apa pun.
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('asks for a title in plain words instead of a 120-character maximum', async () => {
    const screen = await renderPage()

    await screen
      .getByRole('button', { name: /Tambah informasi/i })
      .first()
      .click()

    const title = screen.getByLabelText('Judul')
    await userEvent.fill(title, 'A')
    await userEvent.clear(title)

    const alert = screen.getByRole('alert')
    await expect.element(alert).toHaveTextContent('Judul wajib diisi.')
    await expect.element(alert).not.toHaveTextContent('120')
  })

  it('asks for confirmation before saving when a guide with steps changes kind', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'guide-1',
        kind: 'GUIDE',
        title: 'Cara booking',
        body: '',
        steps: [
          {
            id: 'step-1',
            sortOrder: 0,
            title: 'Buka jadwal',
            body: null,
            imageUrl: null,
            videoUrl: null,
          },
        ],
      }),
    ])

    const screen = await renderPage()

    await screen.getByRole('button', { name: /^Ubah$/ }).click()
    await screen.getByRole('combobox').first().click()
    await userEvent.click(screen.getByRole('option', { name: 'Pengumuman' }))

    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
    await expect
      .element(screen.getByText(/Mengubah jenis dari Panduan/))
      .toBeVisible()
  })

  it('asks for confirmation before deleting an item', async () => {
    itemsMock.mockResolvedValue([makeItem({ id: 'x', title: 'Hapus saya' })])

    const screen = await renderPage()

    await screen.getByRole('button', { name: /Hapus$/ }).click()
    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
    await expect
      .element(screen.getByText(/"Hapus saya" dihapus permanen/))
      .toBeVisible()
  })

  it('keeps the save button disabled while a step image is still uploading', async () => {
    const item = makeItem({
      id: 'guide-upload',
      kind: 'GUIDE',
      title: 'Cara booking',
      body: '',
      steps: [
        {
          id: 'step-1',
          sortOrder: 0,
          title: 'Buka jadwal',
          body: null,
          imageUrl: null,
          videoUrl: null,
        },
      ],
    })
    itemsMock.mockResolvedValue([item])
    // Unggahan sengaja menggantung sampai tes melepasnya.
    uploadMock.mockReturnValue(new Promise<string>(() => undefined))

    const screen = await renderPage()

    await screen.getByRole('button', { name: /^Ubah$/ }).click()
    const input = await waitForInput('.sr-only[type="file"]')
    await userEvent.upload(
      input,
      new File(['x'], 'langkah.png', {
        type: 'image/png',
      })
    )

    // Dua penanda: label tombol unggah dan baris status di kartu langkah.
    await expect
      .element(
        screen.getByRole('status').filter({ hasText: 'Mengunggah...' }).first()
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Simpan' }))
      .toBeDisabled()
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('does not send publishedAt when the publish field is blank while editing', async () => {
    const item = makeItem({
      id: 'edit-1',
      title: 'Pengumuman lama',
      publishedAt: '2026-01-02T03:04:00.000Z',
    })
    itemsMock.mockResolvedValue([item])
    updateMock.mockResolvedValue(item)

    const screen = await renderPage()

    await screen.getByRole('button', { name: /^Ubah$/ }).click()
    const publish = await waitForInput('#info-published')
    expect(publish.value).toBe(isoToLocalInput(item.publishedAt))
    await userEvent.clear(publish)

    await screen.getByRole('button', { name: 'Simpan' }).click()

    await vi.waitFor(() => expect(updateMock).toHaveBeenCalled())
    const [id, payload] = updateMock.mock.calls[0] as [string, InfoItemInput]
    expect(id).toBe('edit-1')
    expect(payload).not.toHaveProperty('publishedAt')
  })
})

/** Isi dialog dipasang Radix setelah klik, jadi isian ditunggu, bukan dicari sekali. */
async function waitForInput(selector: string): Promise<HTMLInputElement> {
  const holder: { element: HTMLInputElement | null } = { element: null }
  await vi.waitFor(() => {
    holder.element = document.querySelector<HTMLInputElement>(selector)
    expect(holder.element).not.toBeNull()
  })
  if (!holder.element) throw new Error(`Input ${selector} not found`)
  return holder.element
}
