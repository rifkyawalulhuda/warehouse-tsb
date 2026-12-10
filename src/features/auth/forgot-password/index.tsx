import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Loader2, MailCheck } from 'lucide-react'
import { apiErrorMessage } from '@/lib/api/client'
import { requestPasswordReset } from '@/lib/api/endpoints'
import { useT } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthLayout } from '../auth-layout'

/**
 * Halaman "Lupa kata sandi".
 *
 * Jawaban sukses sengaja selalu sama, baik email itu terdaftar maupun tidak:
 * membedakan keduanya akan memberi tahu orang luar email mana yang punya akun.
 */
export function ForgotPassword() {
  const t = useT()
  const [email, setEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid || pending) return

    setPending(true)
    setError(null)
    try {
      await requestPasswordReset(email.trim())
      setSent(true)
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className='text-2xl font-semibold tracking-tight'>
        {t('auth.forgotTitle')}
      </h1>

      {sent ? (
        <div className='mt-6 grid gap-4'>
          <p className='flex items-start gap-2 rounded-lg border border-emerald-600/30 bg-emerald-600/5 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300'>
            <MailCheck className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
            <span>{t('auth.forgotSent')}</span>
          </p>
          <Link
            to='/sign-in'
            className='text-sm font-medium text-primary hover:underline'
          >
            {t('auth.forgotBack')}
          </Link>
        </div>
      ) : (
        <>
          <p className='mt-1.5 mb-6 text-sm text-muted-foreground'>
            {t('auth.forgotSubtitle')}
          </p>

          <form onSubmit={handleSubmit} className='grid gap-4' noValidate>
            <div className='grid gap-1.5'>
              <Label htmlFor='forgot-email'>{t('auth.email')}</Label>
              <Input
                id='forgot-email'
                type='email'
                inputMode='email'
                autoComplete='email'
                autoCapitalize='none'
                spellCheck={false}
                autoFocus
                className='h-11'
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            {error && (
              <p role='alert' className='text-[13px] text-destructive'>
                {error}
              </p>
            )}

            <Button
              type='submit'
              className='h-11 w-full'
              disabled={!valid || pending}
            >
              {pending && (
                <Loader2 className='animate-spin' aria-hidden='true' />
              )}
              {t('auth.forgotSubmit')}
            </Button>
          </form>

          <p className='mt-6 text-xs text-muted-foreground'>
            {t('auth.forgotHint')}
          </p>
          <Link
            to='/sign-in'
            className='mt-2 inline-block text-sm font-medium text-primary hover:underline'
          >
            {t('auth.forgotBack')}
          </Link>
        </>
      )}
    </AuthLayout>
  )
}
