import { useCallback } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { RequireAuth } from '@/components/require-auth'
import { InfoPage } from '@/features/info-board/customer/page'
import {
  parseInfoSearch,
  type InfoSearch,
} from '@/features/info-board/customer/lib'
import { useIsDesktop } from '@/hooks/use-media-query'

/**
 * Papan Informasi customer — daftar penuh. Di desktop item pertama langsung
 * dipilih dan URL diganti ke `/info/$itemId`; di ponsel halaman ini adalah
 * layar daftar saja.
 */
export const Route = createFileRoute('/_authenticated/info/')({
  validateSearch: parseInfoSearch,
  component: InfoRoute,
})

function InfoRoute() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()

  const onNavigate = useCallback(
    (id: string) => {
      void navigate({
        to: '/info/$itemId',
        params: { itemId: id },
        search,
        replace: isDesktop,
      })
    },
    [navigate, search, isDesktop]
  )

  const onSearchChange = useCallback(
    (next: InfoSearch) => {
      void navigate({ to: '/info', search: next, replace: true })
    },
    [navigate]
  )

  return (
    <RequireAuth roles={['CUSTOMER']}>
      <InfoPage
        search={search}
        onNavigate={onNavigate}
        onSearchChange={onSearchChange}
      />
    </RequireAuth>
  )
}
