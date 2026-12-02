import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { AccountProfile } from '@/lib/api/types'
import { AvatarSection } from './avatar-section'

const uploadAvatar = vi.fn()
const updateAccountAvatar = vi.fn()

vi.mock('@/lib/api/endpoints', () => ({
  uploadAvatar: (...args: unknown[]) => uploadAvatar(...args),
  updateAccountAvatar: (...args: unknown[]) => updateAccountAvatar(...args),
}))

/**
 * Pemotongan gambar diuji terpisah; di sini yang dinilai adalah urutan
 * unggah → simpan dan perilaku tombolnya, jadi pemotongan dibuat identitas.
 */
vi.mock('@/lib/image-downscale', () => ({
  downscaleImage: (file: Blob) => Promise.resolve(file),
}))

function makeProfile(overrides: Partial<AccountProfile> = {}): AccountProfile {
  return {
    id: 'u1',
    name: 'Budi Santoso',
    email: 'budi@example.com',
    phone: null,
    avatarUrl: null,
    role: 'CUSTOMER',
    customerName: 'PT Alpha Logistik',
    canApproveBooking: false,
    createdAt: '2024-03-11T02:00:00.000Z',
    activeSessions: 1,
    ...overrides,
  }
}

async function mount(profile: AccountProfile) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })

  function Wrap({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  }

  return render(<AvatarSection profile={profile} />, { wrapper: Wrap })
}

function fileInput(container: HTMLElement) {
  return container.querySelector('#account-avatar') as HTMLInputElement
}

beforeEach(() => {
  uploadAvatar.mockReset()
  updateAccountAvatar.mockReset()
})

describe('foto profil', () => {
  it('tanpa foto, hanya menawarkan pilih foto dan tidak menawarkan hapus', async () => {
    const screen = await mount(makeProfile())

    expect(screen.getByRole('button', { name: 'Pilih foto' })).toBeTruthy()
    expect(screen.container.textContent).not.toContain('Hapus foto')
    // Inisial nama tetap jadi tampilan cadangan.
    expect(screen.container.textContent).toContain('BS')
  })

  it('mengunggah berkas lalu menyimpan URL yang dikembalikan server', async () => {
    uploadAvatar.mockResolvedValue('/api/uploads/avatar-1-abcd1234.png')
    updateAccountAvatar.mockResolvedValue(
      makeProfile({ avatarUrl: '/api/uploads/avatar-1-abcd1234.png' })
    )
    const screen = await mount(makeProfile())

    const file = new File(['png'], 'foto.png', { type: 'image/png' })
    await userEvent.upload(fileInput(screen.container), file)

    // URL yang disimpan harus URL dari server, bukan object URL lokal: yang
    // disimpan di database adalah rujukan berkas, bukan isinya.
    await vi.waitFor(() =>
      expect(updateAccountAvatar).toHaveBeenCalledWith({
        avatarUrl: '/api/uploads/avatar-1-abcd1234.png',
      })
    )
  })

  it('menghapus foto lewat konfirmasi, dan membatalkan tidak memanggil server', async () => {
    updateAccountAvatar.mockResolvedValue(makeProfile({ avatarUrl: null }))
    const screen = await mount(
      makeProfile({ avatarUrl: '/api/uploads/avatar-1-abcd1234.png' })
    )

    await userEvent.click(screen.getByRole('button', { name: 'Hapus foto' }))

    const dialog = () =>
      screen.container.ownerDocument.querySelector(
        '[role="alertdialog"]'
      ) as HTMLElement | null

    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    const cancel = Array.from(dialog()!.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Batal'
    )
    await userEvent.click(cancel as HTMLButtonElement)

    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(updateAccountAvatar).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Hapus foto' }))
    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    const buttons = Array.from(dialog()!.querySelectorAll('button'))
    await userEvent.click(buttons[buttons.length - 1] as HTMLButtonElement)

    await vi.waitFor(() =>
      expect(updateAccountAvatar).toHaveBeenCalledWith({ avatarUrl: null })
    )
  })

  it('menampilkan galat dari server di dalam seksi', async () => {
    updateAccountAvatar.mockRejectedValue(
      new Error('Foto profil harus diunggah dari halaman ini.')
    )
    uploadAvatar.mockResolvedValue('/api/uploads/avatar-1-abcd1234.png')
    const screen = await mount(makeProfile())

    const file = new File(['png'], 'foto.png', { type: 'image/png' })
    await userEvent.upload(fileInput(screen.container), file)

    await vi.waitFor(() =>
      expect(screen.container.textContent).toContain(
        'Foto profil harus diunggah'
      )
    )
  })
})
