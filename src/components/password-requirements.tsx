import { Check, X } from 'lucide-react'
import { useT, type MessageKey } from '@/lib/i18n'
import { passwordChecks, type PasswordRule } from '@/lib/password'
import { cn } from '@/lib/utils'

const RULES: { rule: PasswordRule; key: MessageKey }[] = [
  { rule: 'minLength', key: 'password.rule.minLength' },
  { rule: 'lower', key: 'password.rule.lower' },
  { rule: 'upper', key: 'password.rule.upper' },
  { rule: 'digit', key: 'password.rule.digit' },
  { rule: 'symbol', key: 'password.rule.symbol' },
]

type PasswordRequirementsProps = {
  value: string
  className?: string
}

/**
 * Daftar syarat kata sandi yang berubah saat pengguna mengetik. Syarat yang
 * belum terpenuhi ditandai X redup, bukan disembunyikan, supaya pengguna tahu
 * apa yang masih kurang sebelum menekan Simpan.
 */
export function PasswordRequirements({
  value,
  className,
}: PasswordRequirementsProps) {
  const t = useT()
  const checks = passwordChecks(value)

  return (
    <div className={cn('grid gap-1.5', className)}>
      <ul className='grid gap-1 text-xs'>
        {RULES.map(({ rule, key }) => {
          const met = checks[rule]
          return (
            <li
              key={rule}
              className={cn(
                'flex items-center gap-1.5',
                met
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-muted-foreground'
              )}
            >
              {met ? (
                <Check className='size-3.5 shrink-0' aria-hidden='true' />
              ) : (
                <X className='size-3.5 shrink-0' aria-hidden='true' />
              )}
              <span>{t(key)}</span>
            </li>
          )
        })}
      </ul>
      {!checks.maxBytes && (
        <p role='alert' className='text-xs text-destructive'>
          {t('password.rule.maxBytes')}
        </p>
      )}
    </div>
  )
}
