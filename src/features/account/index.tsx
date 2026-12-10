import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Settings2 } from 'lucide-react'
import { fetchAccount } from '@/lib/api/endpoints'
import { formatDate, roleLabels } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import { AvatarSection } from './avatar-section'
import { EmailSection } from './email-section'
import { PasswordSection } from './password-section'
import { ProfileSection } from './profile-section'
import { SessionsSection } from './sessions-section'

/**
 * Pengaturan Akun.
 *
 * Satu halaman untuk semua peran. Yang berbeda antar peran hanya keterangan
 * identitas (peran, perusahaan) dan tautan ke Pengaturan Gudang yang muncul
 * untuk Admin — isinya sendiri sama, jadi tidak ada cabang tata letak yang
 * harus dijaga dua kali.
 *
 * Susunannya: kepala halaman memuat foto dan identitas (yang tidak pernah
 * diubah lewat formulir panjang), lalu empat kartu yang bisa dilipat. Semua
 * kartu mulai terlipat — halaman ini dibuka untuk satu keperluan saja, dan
 * lima formulir terbuka sekaligus membuat yang dicari tenggelam. Baris ringkas
 * di kartu terlipat tetap menyebut isinya, jadi tidak perlu membuka untuk
 * sekadar melihat email atau jumlah perangkat.
 */
export function AccountPage() {
  const t = useT()
  const account = useQuery({ queryKey: ['account'], queryFn: fetchAccount })

  return (
    <Main className='flex w-full flex-1 flex-col gap-6'>
      <PageHeader
        title={t('account.title')}
        description={t('account.description')}
      />

      {account.isPending && <LoadingBlock />}
      {account.isError && (
        <ErrorBlock error={account.error} onRetry={() => account.refetch()} />
      )}

      {account.data && (
        <div className='mx-auto flex w-full max-w-3xl flex-col gap-5'>
          <section className='relative overflow-hidden rounded-2xl border bg-card shadow-xs'>
            {/* Sapuan warna tipis di tepi atas memberi kedalaman tanpa
                mengubah kontras teks: warnanya diturunkan dari `primary`
                sehingga ikut tema terang dan gelap. */}
            <div
              aria-hidden
              className='pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-primary/[0.07] to-transparent'
            />
            <div className='relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:p-7'>
              <AvatarSection profile={account.data} />

              <div className='min-w-0 flex-1 space-y-4'>
                <div className='space-y-1'>
                  <p className='truncate text-lg font-semibold tracking-tight'>
                    {account.data.name}
                  </p>
                  <p className='truncate font-mono text-xs text-muted-foreground'>
                    {account.data.email}
                  </p>
                </div>

                <div className='flex flex-wrap items-center gap-2'>
                  <Badge variant='secondary'>
                    {roleLabels[account.data.role]}
                  </Badge>
                  {account.data.customerName && (
                    <Badge variant='outline'>{account.data.customerName}</Badge>
                  )}
                </div>

                <dl className='flex flex-wrap gap-x-10 gap-y-3 border-t pt-4'>
                  <div className='space-y-0.5'>
                    <dt className='text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase'>
                      {t('account.memberSince')}
                    </dt>
                    <dd className='text-sm font-medium'>
                      {formatDate(account.data.createdAt)}
                    </dd>
                  </div>
                  <div className='space-y-0.5'>
                    <dt className='text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase'>
                      {t('account.sessions.active')}
                    </dt>
                    <dd className='text-sm font-medium tabular-nums'>
                      {account.data.activeSessions}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          <ProfileSection profile={account.data} />
          <EmailSection profile={account.data} />
          <PasswordSection />
          <SessionsSection profile={account.data} />

          <section className='rounded-xl border bg-muted/30 px-5 py-4 text-sm sm:px-7'>
            <p className='font-medium'>{t('account.help.title')}</p>
            <p className='mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground'>
              {t('account.help.body')}
            </p>
            {account.data.role === 'ADMIN' && (
              <Link
                to='/settings'
                className='mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline'
              >
                <Settings2 className='size-3.5' aria-hidden />
                {t('account.help.warehouseSettings')}
              </Link>
            )}
          </section>
        </div>
      )}
    </Main>
  )
}
