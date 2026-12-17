/**
 * Satu-satunya tempat penandaan baca papan informasi customer.
 *
 * Optimistis: titik "BARU" hilang seketika, POST menyusul. Bila POST gagal,
 * cache disegarkan ulang supaya "BARU" kembali — tanpa toast, karena gagal
 * menandai baca tidak boleh mengganggu pembacaan yang sedang berlangsung.
 *
 * Dipisah dari komponen karena artikelnya kini dirender di dua rute
 * (`/info` di desktop dan `/info/$itemId`) dan kartu Beranda membaca cache
 * yang sama.
 */
import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { markInfoRead } from '@/lib/api/endpoints'
import type { InfoBoard } from '@/lib/api/types'

export const INFO_QUERY_KEY = ['info'] as const

export function useMarkInfoRead() {
  const queryClient = useQueryClient()

  return useCallback(
    async (id: string) => {
      queryClient.setQueryData<InfoBoard>(INFO_QUERY_KEY, (current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === id ? { ...item, read: true } : item
              ),
            }
          : current
      )

      try {
        await markInfoRead(id)
      } catch {
        await queryClient.invalidateQueries({ queryKey: INFO_QUERY_KEY })
      }
    },
    [queryClient]
  )
}
