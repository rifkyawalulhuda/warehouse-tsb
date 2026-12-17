import { useSyncExternalStore } from 'react'

/**
 * Nilai sebuah media query, ikut berubah saat jendela diubah ukurannya.
 *
 * Dipakai untuk memilih perilaku yang tidak bisa dinyatakan dengan kelas
 * Tailwind: di desktop item pertama papan informasi terpilih otomatis dan
 * berpindah item memakai `replace`; di ponsel daftar dan bacaan adalah dua
 * layar sehingga perpindahan harus menumpuk riwayat.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false
  )
}

/** Sama dengan ambang `lg` Tailwind. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1024px)')
}
