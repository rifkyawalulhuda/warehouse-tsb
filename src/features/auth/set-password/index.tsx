import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Loader2, ShieldAlert } from 'lucide-react'
import { apiErrorMessage } from '@/lib/api/client'
import { checkPasswordToken, setPasswordWithToken } from '@/lib/api/endpoints'
import type { PasswordTokenCheck } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { isStrongPassword } from '@/lib/password'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/password-input'
import { PasswordRequirements } from '@/components/password-requirements'
import { AuthLayout } from '../auth-layout'

type TokenState = PasswordTokenCheck | null

/**
 * Halaman pembuatan kata sandi lewat tautan dari email.
 *
 * Dipakai untuk dua tujuan: undangan akun baru (INVITE) dan atur ulang kata
 * sandi (RESET). Pemeriksaan token memakai `useEffect`, bukan `useQuery`, agar
 * halaman ini bisa dirender tanpa `QueryClientProvider`.
 */
export function SetPassword({ token }: { token?: string }) {
  const t = useT()
  const navigate = useNavigate()

  // Tanpa token tidak ada yang perlu ditanyakan ke server: keadaan awal sudah
  // "tidak berlaku", jadi efek di bawah hanya berjalan untuk token yang ada.
  const [check, setCheck] = useState<TokenState>(
    token ? null : { valid: false }
  )
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return

    let alive = true
    checkPasswordToken(token)
      .then((result) => {
        if (alive) setCheck(result)
      })
      .catch(() => {
        if (alive) setCheck({ valid: false })
      })
    return () => {
      alive = false
    }
  }, [token])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!token || !isStrongPassword(next) || next !== repeat || pending) return

    setPending(true)
    setError(null)
    try {
      const result = await setPasswordWithToken(token, next)
      // Token dibuang dari address bar sebelum berpindah halaman: tautan ini
      // sekali pakai, dan riwayat peramban tidak perlu menyimpannya.
      window.history.replaceState({}, '', '/set-password')
      navigate({
        to: '/sign-in',
        search: { email: result.email, reset: 1 },
        replace: true,
      })
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  if (check === null) {
    return (
      <AuthLayout>
        <p
          role='status'
          className='flex items-center gap-2 text-sm text-muted-foreground'
        >
          <Loader2 className='size-4 animate-spin' aria-hidden='true' />
          {t('auth.submitting')}
        </p>
      </AuthLayout>
    )
  }

  if (!check.valid) {
    return (
      <AuthLayout>
        <h1 className='text-2xl font-semibold tracking-tight'>
          {t('auth.setInvalidTitle')}
        </h1>
        <p className='mt-1.5 mb-6 flex items-start gap-2 text-sm text-muted-foreground'>
          <ShieldAlert className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
          <span>{t('auth.setInvalidBody')}</span>
        </p>
        <Link
          to='/forgot-password'
          className='text-sm font-medium text-primary hover:underline'
        >
          {t('auth.setRequestNew')}
        </Link>
      </AuthLayout>
    )
  }

  const title =
    check.purpose === 'INVITE' ? t('auth.setTitle') : t('auth.setResetTitle')
  const subtitle =
    check.purpose === 'INVITE'
      ? t('auth.setInviteSubtitle', { email: check.email })
      : t('auth.setSubtitle', { email: check.email })

  return (
    <AuthLayout>
      <h1 className='text-2xl font-semibold tracking-tight'>{title}</h1>
      <p className='mt-1.5 mb-6 text-sm text-muted-foreground'>{subtitle}</p>

      <form onSubmit={handleSubmit} className='grid gap-4' noValidate>
        <div className='grid gap-1.5'>
          <Label htmlFor='set-password'>{t('auth.setPassword')}</Label>
          <PasswordInput
            id='set-password'
            autoComplete='new-password'
            className='[&_input]:h-11'
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
          <PasswordRequirements value={next} />
        </div>

        <div className='grid gap-1.5'>
          <Label htmlFor='set-password-repeat'>{t('auth.setRepeat')}</Label>
          <PasswordInput
            id='set-password-repeat'
            autoComplete='new-password'
            className='[&_input]:h-11'
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
          />
          {repeat.length > 0 && next !== repeat && (
            <p className='text-xs text-destructive'>{t('auth.setMismatch')}</p>
          )}
        </div>

        {error && (
          <p role='alert' className='text-[13px] text-destructive'>
            {error}
          </p>
        )}

        <Button
          type='submit'
          className='h-11 w-full'
          disabled={
            pending ||
            !isStrongPassword(next) ||
            next.length === 0 ||
            next !== repeat
          }
        >
          {pending && <Loader2 className='animate-spin' aria-hidden='true' />}
          {t('auth.setSubmit')}
        </Button>
      </form>
    </AuthLayout>
  )
}
