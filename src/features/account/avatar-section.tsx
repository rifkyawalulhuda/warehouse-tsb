import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, ImageUp, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth-store'
import { apiErrorMessage } from '@/lib/api/client'
import { updateAccountAvatar, uploadAvatar } from '@/lib/api/endpoints'
import type { AccountProfile } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { downscaleImage } from '@/lib/image-downscale'
import { initials } from '@/lib/initials'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { SectionPanel } from '@/features/settings/section-panel'

/**
 * Sisi terpanjang foto yang disimpan.
 *
 * Avatar tampil paling besar 96 px (halaman ini) dan 32 px (sidebar). 512 px
 * menutupi keduanya di layar retina tanpa menyimpan foto ponsel 4000 px yang
 * hanya membuat unggahan lambat di jaringan gudang.
 */
const AVATAR_MAX_EDGE = 512

/**
 * Foto profil.
 *
 * Disimpan segera setelah dipilih, tanpa tombol Simpan seperti seksi lain:
 * tidak ada teks yang perlu diketik, dan pratinjau di bawah sudah menunjukkan
 * hasil akhirnya. Menghapus foto memakai dialog konfirmasi karena berkasnya
 * benar-benar dibuang dari server — bukan sekadar disembunyikan.
 */
export function AvatarSection({ profile }: { profile: AccountProfile }) {
  const t = useT()
  const queryClient = useQueryClient()
  const setUser = useAuthStore((state) => state.setUser)
  const inputRef = useRef<HTMLInputElement>(null)

  const [reading, setReading] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async (file: Blob | null) => {
      // Unggahan dan penyimpanan URL satu transaksi dari sudut pandang
      // pengguna: bila menyimpan gagal, berkas yang terlanjur diunggah akan
      // disapu job pembersih karena tidak dirujuk siapa pun.
      if (!file) return updateAccountAvatar({ avatarUrl: null })
      const url = await uploadAvatar(file)
      return updateAccountAvatar({ avatarUrl: url })
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['account'], data)
      // Sidebar menggambar dari simpanan sesi, bukan dari query ini. Tanpa
      // pembaruan di sini foto baru baru terlihat setelah halaman dimuat ulang.
      const current = useAuthStore.getState().user
      if (current) setUser({ ...current, avatarUrl: data.avatarUrl })
      setProblem(null)
      toast.success(
        data.avatarUrl ? t('account.avatar.saved') : t('account.avatar.removed')
      )
    },
    onError: (error) => setProblem(apiErrorMessage(error)),
  })

  const busy = reading || save.isPending

  async function handleFile(file: File | undefined) {
    if (!file) return
    setProblem(null)
    setReading(true)
    try {
      save.mutate(await downscaleImage(file, AVATAR_MAX_EDGE))
    } catch {
      // `downscaleImage` melempar galat peramban untuk berkas yang bukan
      // gambar sungguhan (mis. berkas rusak yang dinamai .jpg).
      setProblem(t('account.avatar.unreadable'))
    } finally {
      setReading(false)
      // Mengosongkan nilai input membuat berkas yang sama bisa dipilih ulang
      // setelah percobaan yang gagal.
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <SectionPanel
      icon={ImageUp}
      title={t('account.avatar.title')}
      description={t('account.avatar.description')}
      footerNote={t('account.avatar.footer')}
    >
      <div className='flex flex-wrap items-center gap-x-6 gap-y-4'>
        {/* Avatar itu sendiri adalah tombol: 96 px jauh lebih mudah dikenai
            jempol daripada tombol 32 px di sebelahnya, dan orang memang
            mencoba mengetuk fotonya lebih dulu. */}
        <button
          type='button'
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-label={t('account.avatar.changePhoto')}
          className='group relative shrink-0 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50'
        >
          <Avatar className='size-24 rounded-2xl'>
            {profile.avatarUrl && (
              <AvatarImage src={profile.avatarUrl} alt='' />
            )}
            <AvatarFallback className='rounded-2xl text-2xl'>
              {initials(profile.name)}
            </AvatarFallback>
          </Avatar>
          <span
            aria-hidden
            className='pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100'
          >
            <Camera className='size-7' />
          </span>
        </button>

        <div className='flex min-w-0 flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <input
              ref={inputRef}
              id='account-avatar'
              type='file'
              accept='image/png,image/jpeg'
              className='sr-only'
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? (
                <Loader2 className='size-4 animate-spin' aria-hidden='true' />
              ) : (
                <ImageUp className='size-4' aria-hidden='true' />
              )}
              {busy
                ? t('account.avatar.uploading')
                : profile.avatarUrl
                  ? t('account.avatar.replace')
                  : t('account.avatar.upload')}
            </Button>
            {profile.avatarUrl && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 className='size-4' aria-hidden='true' />
                {t('account.avatar.remove')}
              </Button>
            )}
          </div>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('account.avatar.hint')}
          </p>
          {/* Galat diletakkan tepat di bawah tombolnya, bukan di kaki seksi:
              yang perlu diperbaiki adalah berkas yang baru saja dipilih. */}
          {problem && (
            <p role='alert' className='text-xs text-destructive'>
              {problem}
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        destructive
        isLoading={save.isPending}
        title={t('account.avatar.removeTitle')}
        desc={t('account.avatar.removeBody')}
        cancelBtnText={t('account.avatar.cancel')}
        confirmText={t('account.avatar.removeConfirm')}
        handleConfirm={() => {
          setConfirmRemove(false)
          save.mutate(null)
        }}
      />
    </SectionPanel>
  )
}
