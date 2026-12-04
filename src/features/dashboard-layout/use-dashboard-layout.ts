import { useCallback, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useT } from '@/lib/i18n'
import { fetchDashboardLayouts, saveDashboardLayout } from '@/lib/api/endpoints'
import type { DashboardSurface } from '@/lib/api/types'
import {
  defaultLayout,
  moveCard,
  normalizeLayout,
  toggleHidden,
  type DashboardCardMeta,
  type LayoutState,
} from './model'

export type DashboardLayoutApi = {
  /** Semua kartu dalam urutan tersimpan, termasuk yang disembunyikan. */
  ordered: DashboardCardMeta[]
  /** Kartu yang benar-benar dirender, sudah terurut. */
  visible: DashboardCardMeta[]
  hidden: string[]
  /** True selama susunan awal masih dimuat; kartu ditahan agar tidak berkedip. */
  isLoading: boolean
  isSaving: boolean
  move: (key: string, delta: -1 | 1) => void
  toggle: (key: string) => void
  reset: () => void
}

/**
 * Susunan kartu satu dashboard, tersimpan di akun.
 *
 * Preferensi tampilan TIDAK PERNAH menggagalkan dashboard: kalau permintaan
 * gagal, susunan bawaan yang dipakai dan tidak ada galat yang ditampilkan.
 * Yang diberi tahu hanya kegagalan MENYIMPAN, karena di situ orang perlu tahu
 * bahwa perubahannya tidak bertahan.
 */
export function useDashboardLayout(
  surface: DashboardSurface,
  cards: DashboardCardMeta[]
): DashboardLayoutApi {
  const t = useT()
  const queryClient = useQueryClient()
  const known = useMemo(() => cards.map((card) => card.key), [cards])

  const query = useQuery({
    queryKey: ['dashboard-layout', surface],
    queryFn: fetchDashboardLayouts,
    // Gagal memuat bukan alasan mengulang terus-menerus; bawaan sudah cukup.
    retry: false,
    staleTime: 60_000,
  })

  const saved = query.data?.find((row) => row.surface === surface) ?? null
  const normalized = useMemo(() => normalizeLayout(saved, known), [saved, known])

  /**
   * Susunan yang sedang dilihat. Null berarti "ikut server" — begitu pengguna
   * menggeser, nilai ini yang memimpin supaya layar berubah seketika tanpa
   * menunggu jawaban server.
   */
  const [override, setOverride] = useState<LayoutState | null>(null)
  const lastSaved = useRef<LayoutState | null>(null)

  const state = override ?? normalized

  const mutation = useMutation({
    // Mutasi diserialkan: klik cepat mengirim beberapa PUT, dan jawaban yang
    // datang tidak berurutan bisa membuat `lastSaved` menyimpan versi lama.
    // Dengan scope, permintaan berikutnya menunggu yang sebelumnya selesai.
    scope: { id: `dashboard-layout-${surface}` },
    mutationFn: (next: LayoutState) =>
      saveDashboardLayout(surface, { cardOrder: next.order, hidden: next.hidden }),
    onSuccess: (_data, next) => {
      lastSaved.current = next
      void queryClient.invalidateQueries({ queryKey: ['dashboard-layout', surface] })
    },
    onError: () => {
      // Kembalikan yang terakhir benar-benar tersimpan, bukan bawaan: orang
      // yang sudah menata sebelumnya tidak boleh kehilangan seluruh susunannya
      // hanya karena satu permintaan gagal.
      setOverride(lastSaved.current)
      toast.error(t('dashboardLayout.saveFailed'))
    },
  })
  const { mutate, isPending } = mutation

  const commit = useCallback(
    (next: LayoutState) => {
      setOverride(next)
      mutate(next)
    },
    [mutate]
  )

  const move = useCallback(
    (key: string, delta: -1 | 1) => {
      commit({ ...state, order: moveCard(state.order, key, delta) })
    },
    [commit, state]
  )

  const toggle = useCallback(
    (key: string) => {
      commit({ ...state, hidden: toggleHidden(state.hidden, key) })
    },
    [commit, state]
  )

  const reset = useCallback(() => {
    commit(defaultLayout(known))
  }, [commit, known])

  const byKey = useMemo(() => new Map(cards.map((card) => [card.key, card])), [cards])
  const ordered = useMemo(
    () => state.order.map((key) => byKey.get(key)).filter((card) => card !== undefined),
    [state.order, byKey]
  )

  return {
    ordered,
    visible: ordered.filter((card) => !state.hidden.includes(card.key)),
    hidden: state.hidden,
    isLoading: query.isPending,
    isSaving: isPending,
    move,
    toggle,
    reset,
  }
}
