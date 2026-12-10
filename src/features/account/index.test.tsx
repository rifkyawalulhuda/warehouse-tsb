import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { AccountProfile } from '@/lib/api/types'
import { AccountPage } from './index'

// Halaman memakai <Link> yang butuh router; untuk tes ini yang dinilai isinya,
// bukan navigasinya.
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

const updateProfile = vi.fn()
const updateAccountEmail = vi.fn()
const updateAccountPassword = vi.fn()
const revokeOtherSessions = vi.fn()

vi.mock('@/lib/api/endpoints', () => ({
  fetchAccount: vi.fn(),
  updateProfile: (...args: unknown[]) => updateProfile(...args),
  updateAccountEmail: (...args: unknown[]) => updateAccountEmail(...args),
  updateAccountPassword: (...args: unknown[]) => updateAccountPassword(...args),
  updateAccountAvatar: vi.fn(),
  uploadAvatar: vi.fn(),
  revokeOtherSessions: (...args: unknown[]) => revokeOtherSessions(...args),
}))

function makeProfile(overrides: Partial<AccountProfile> = {}): AccountProfile {
  return {
    id: 'u1',
    name: 'Siti Nurhaliza',
    email: 'siti@gudang-nusantara.co.id',
    phone: '0812 3456 7890',
    avatarUrl: null,
    role: 'ADMIN',
    customerName: null,
    canApproveBooking: true,
    createdAt: '2024-03-11T02:00:00.000Z',
    activeSessions: 1,
    ...overrides,
  }
}

async function mount(profile: AccountProfile) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  queryClient.setQueryData(['account'], profile)

  function Wrap({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  }

  return render(<AccountPage />, { wrapper: Wrap })
}

/** Kartu seksi yang judulnya disebut. */
function findSection(
  screen: Awaited<ReturnType<typeof mount>>,
  section: string
) {
  const panels = screen.container.querySelectorAll('section')
  for (const panel of panels) {
    if (panel.querySelector('h2')?.textContent?.trim() !== section) continue
    return panel as HTMLElement
  }
  throw new Error(`Seksi "${section}" tidak ditemukan`)
}

/**
 * Buka kartu seksi bila masih terlipat.
 *
 * Semua kartu mulai terlipat, jadi setiap tes yang menyentuh isinya harus
 * membukanya lebih dulu — sama seperti pengguna.
 */
async function openSection(
  screen: Awaited<ReturnType<typeof mount>>,
  section: string
) {
  const panel = findSection(screen, section)
  const trigger = panel.querySelector(
    'button[aria-expanded]'
  ) as HTMLButtonElement | null
  if (trigger && trigger.getAttribute('aria-expanded') === 'false') {
    await userEvent.click(trigger)
    await vi.waitFor(() =>
      expect(trigger.getAttribute('aria-expanded')).toBe('true')
    )
  }
  return panel
}

/** Tombol simpan milik seksi yang sudah dibuka. */
function saveButtonOf(panel: HTMLElement) {
  const buttons = panel.querySelectorAll('button')
  const save = buttons[buttons.length - 1]
  if (!save) throw new Error('Tombol simpan tidak ditemukan')
  return save as HTMLButtonElement
}

describe('Pengaturan Akun', () => {
  it('mulai terlipat, menyebut ringkasannya, dan terbuka saat judul diklik', async () => {
    const screen = await mount(makeProfile())

    const panel = findSection(screen, 'Profil')
    const trigger = panel.querySelector(
      'button[aria-expanded]'
    ) as HTMLButtonElement

    // Semua kartu mulai terlipat: halaman dibuka untuk satu keperluan, bukan
    // untuk melihat lima formulir sekaligus.
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(panel.querySelector('#account-name')).toBeNull()

    // Ringkasan memakai nilai tersimpan, jadi kartu terlipat tetap menjawab
    // "apa yang tercatat" tanpa perlu dibuka.
    expect(panel.textContent).toContain('Siti Nurhaliza')
    expect(panel.textContent).toContain('0812 3456 7890')

    await openSection(screen, 'Profil')
    await expect
      .element(screen.getByLabelText('Nama lengkap'))
      .toBeInTheDocument()
  })

  it('menampilkan email sebagai ringkasan kartu Email yang terlipat', async () => {
    const screen = await mount(makeProfile())

    const panel = findSection(screen, 'Email')
    expect(panel.textContent).toContain('siti@gudang-nusantara.co.id')
    expect(panel.querySelector('#account-email-new')).toBeNull()
  })

  it('menonaktifkan simpan profil sampai ada perubahan, lalu mengirim nilai terpangkas', async () => {
    updateProfile.mockResolvedValue(
      makeProfile({ name: 'Siti N.', phone: null })
    )
    const screen = await mount(makeProfile())

    const panel = await openSection(screen, 'Profil')
    const save = saveButtonOf(panel)
    expect(save.disabled).toBe(true)

    const name = screen.getByLabelText('Nama lengkap')
    await userEvent.clear(name)
    await userEvent.type(name, '  Siti N.  ')

    await vi.waitFor(() => expect(save.disabled).toBe(false))
    await userEvent.click(save)

    // Spasi di ujung dipangkas sebelum dikirim; server tidak perlu memangkasnya
    // lagi dan nama tersimpan tidak berakhir dengan spasi.
    await vi.waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({
        name: 'Siti N.',
        phone: '0812 3456 7890',
      })
    )
  })

  it('menolak email yang tidak sama tanpa memanggil server', async () => {
    const screen = await mount(makeProfile())
    const panel = await openSection(screen, 'Email')

    await userEvent.type(
      screen.getByLabelText('Email baru', { exact: true }),
      'baru@gudang.id'
    )
    await userEvent.type(
      screen.getByLabelText('Ulangi email baru', { exact: true }),
      'baru@gudang.com'
    )
    await userEvent.type(
      screen.getByLabelText('Kata sandi saat ini', { exact: true }),
      'rahasia123'
    )

    const save = saveButtonOf(panel)
    await vi.waitFor(() => expect(save.disabled).toBe(false))
    await userEvent.click(save)

    await expect
      .element(screen.getByText('Kedua email belum sama.'))
      .toBeInTheDocument()
    expect(updateAccountEmail).not.toHaveBeenCalled()
  })

  it('menolak email baru yang sama dengan email sekarang', async () => {
    const screen = await mount(makeProfile())
    const panel = await openSection(screen, 'Email')

    // Huruf besar-kecil bukan perubahan: server menyimpan email dalam huruf
    // kecil, jadi kalau lolos pemeriksaan klien, server menolaknya dengan pesan
    // lain dan pengguna melihat dua kalimat berbeda untuk satu kesalahan.
    await userEvent.type(
      screen.getByLabelText('Email baru', { exact: true }),
      'SITI@Gudang-Nusantara.co.id'
    )
    await userEvent.type(
      screen.getByLabelText('Ulangi email baru', { exact: true }),
      'SITI@Gudang-Nusantara.co.id'
    )
    await userEvent.type(
      screen.getByLabelText('Kata sandi saat ini', { exact: true }),
      'rahasia123'
    )

    const save = saveButtonOf(panel)
    await vi.waitFor(() => expect(save.disabled).toBe(false))
    await userEvent.click(save)

    await expect
      .element(screen.getByText('Email baru sama dengan email sekarang.'))
      .toBeInTheDocument()
    expect(updateAccountEmail).not.toHaveBeenCalled()
  })

  it('menolak kata sandi baru yang tidak sama tanpa memanggil server', async () => {
    const screen = await mount(makeProfile())
    const panel = await openSection(screen, 'Kata sandi')

    await userEvent.type(
      screen.getByLabelText('Kata sandi sekarang', { exact: true }),
      'rahasia123'
    )
    await userEvent.type(
      screen.getByLabelText('Kata sandi baru', { exact: true }),
      'Sandibaru123!'
    )
    await userEvent.type(
      screen.getByLabelText('Ulangi kata sandi baru', { exact: true }),
      'Sandibaru124!'
    )

    const save = saveButtonOf(panel)
    await vi.waitFor(() => expect(save.disabled).toBe(false))
    await userEvent.click(save)

    await expect
      .element(screen.getByText('Kedua kata sandi baru belum sama.'))
      .toBeInTheDocument()
    expect(updateAccountPassword).not.toHaveBeenCalled()
  })

  it('menonaktifkan tombol keluarkan bila hanya perangkat ini yang masuk', async () => {
    const screen = await mount(makeProfile({ activeSessions: 1 }))
    await openSection(screen, 'Perangkat & sesi')

    await expect
      .element(screen.getByText('1 perangkat sedang masuk'))
      .toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Keluarkan perangkat lain' }))
      .toBeDisabled()
    await expect
      .element(screen.getByText('Hanya perangkat ini.'))
      .toBeInTheDocument()
  })

  it('menawarkan keluarkan perangkat lain saat ada sesi kedua', async () => {
    const screen = await mount(makeProfile({ activeSessions: 3 }))
    await openSection(screen, 'Perangkat & sesi')

    await expect
      .element(screen.getByText('3 perangkat sedang masuk'))
      .toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Keluarkan perangkat lain' }))
      .toBeEnabled()
  })

  it('tidak menampilkan tautan Pengaturan Gudang untuk non-Admin', async () => {
    const screen = await mount(
      makeProfile({ role: 'CHECKER', canApproveBooking: false })
    )

    // Checker tidak berhak membuka /settings; tautan yang tetap tampil hanya
    // akan berakhir di 403.
    expect(screen.container.textContent).not.toContain('Buka Pengaturan Gudang')
  })

  it('menampilkan perusahaan untuk akun customer', async () => {
    const screen = await mount(
      makeProfile({
        role: 'CUSTOMER',
        canApproveBooking: false,
        customerName: 'PT Alpha Logistik',
      })
    )

    await expect
      .element(screen.getByText('PT Alpha Logistik'))
      .toBeInTheDocument()
  })
})
