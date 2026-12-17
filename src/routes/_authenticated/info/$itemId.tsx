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
 * Satu informasi di Papan Informasi customer. Di desktop daftar tetap tampil
 * di kiri dan berpindah item mengganti riwayat; di ponsel halaman ini adalah
 * layar bacaan penuh dengan tautan kembali ke daftar.
 */
export const Route = createFileRoute('/_authenticated/info/$itemId')({
  validateSearch: parseInfoSearch,
  component: InfoItemRoute,
})

function InfoItemRoute() {
  const { itemId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()

  const onNavigate = useCallback(
    (id: string) => {
      if (id === itemId) return
      void navigate({
        to: '/info/$itemId',
        params: { itemId: id },
        search,
        replace: isDesktop,
      })
    },
    [navigate, itemId, search, isDesktop]
  )

  const onSearchChange = useCallback(
    (next: InfoSearch) => {
      void navigate({
        to: '/info/$itemId',
        params: { itemId },
        search: next,
        replace: true,
      })
    },
    [navigate, itemId]
  )

  return (
    <RequireAuth roles={['CUSTOMER']}>
      <InfoPage
        activeId={itemId}
        search={search}
        onNavigate={onNavigate}
        onSearchChange={onSearchChange}
      />
    </RequireAuth>
  )
}
