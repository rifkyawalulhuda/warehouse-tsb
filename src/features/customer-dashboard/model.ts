import type { Booking, CustomerReportDay } from '@/lib/api/types'
import { isOnSite, needsAction } from '@/features/bookings/booking-view'

/* ------------------------------------------------------------------ */
/* Perlu tindakan                                                      */
/* ------------------------------------------------------------------ */

export type ActionReason = 'incomplete' | 'approval'

export type ActionItem = {
  booking: Booking
  /** Apa yang menghalangi booking ini berjalan. */
  reason: ActionReason
  /** Sisa menit sebelum batas persetujuan; negatif berarti sudah lewat. */
  minutesLeft: number | null
}

/**
 * Booking yang menunggu sesuatu DARI customer, diurutkan dari yang paling
 * mendesak.
 *
 * Saringannya memakai `needsAction` yang sama dengan daftar booking, jadi
 * booking yang sudah berakhir (batal, no-show, selesai) tidak pernah muncul di
 * sini meskipun `approval_status`-nya masih PENDING — lihat catatan panjang di
 * `booking-view.ts`.
 */
export function actionItems(
  bookings: readonly Booking[],
  now: Date
): ActionItem[] {
  const items: ActionItem[] = []

  for (const booking of bookings) {
    if (!needsAction(booking)) continue

    const deadline = booking.approvalDeadline
      ? Date.parse(booking.approvalDeadline)
      : Number.NaN

    items.push({
      booking,
      // Data belum lengkap lebih mendesak daripada persetujuan: tanpa data
      // lengkap, Admin juga tidak punya apa pun untuk disetujui.
      reason:
        booking.status === 'BOOKED_INCOMPLETE' ? 'incomplete' : 'approval',
      minutesLeft: Number.isNaN(deadline)
        ? null
        : Math.round((deadline - now.getTime()) / 60_000),
    })
  }

  return items.sort((a, b) => {
    if (a.minutesLeft !== null && b.minutesLeft !== null) {
      return a.minutesLeft - b.minutesLeft
    }
    if (a.minutesLeft !== null) return -1
    if (b.minutesLeft !== null) return 1
    return Date.parse(a.booking.startTime) - Date.parse(b.booking.startTime)
  })
}

/* ------------------------------------------------------------------ */
/* Di gudang sekarang                                                  */
/* ------------------------------------------------------------------ */

export type OnSitePhase = 'processing' | 'assigned' | 'waiting'

export type OnSiteItem = {
  booking: Booking
  phase: OnSitePhase
  /** Menit sejak tahap berjalan dimulai; null bila jejak waktunya kosong. */
  minutes: number | null
}

/** Truk yang sedang bekerja lebih dulu, lalu yang menunggu giliran. */
const PHASE_ORDER: Record<OnSitePhase, number> = {
  processing: 0,
  assigned: 1,
  waiting: 2,
}

/**
 * Truk milik customer yang sedang berada di gudang.
 *
 * Tahap dan waktu hitungnya diambil dari `timeLog`, bukan dari jam booking:
 * "menunggu 24 menit" berarti sejak truk tercatat masuk gerbang, bukan sejak
 * slot yang dijadwalkan.
 */
export function onSiteItems(
  bookings: readonly Booking[],
  now: Date
): OnSiteItem[] {
  const items: OnSiteItem[] = []

  for (const booking of bookings) {
    if (!isOnSite(booking)) continue

    const phase: OnSitePhase =
      booking.status === 'IN_PROGRESS'
        ? 'processing'
        : booking.status === 'DOCK_ASSIGNED'
          ? 'assigned'
          : 'waiting'

    const since =
      phase === 'processing'
        ? booking.timeLog?.processStartedAt
        : phase === 'assigned'
          ? booking.timeLog?.dockAssignedAt
          : booking.timeLog?.gateInAt

    items.push({ booking, phase, minutes: elapsedMinutes(since, now) })
  }

  return items.sort(
    (a, b) =>
      PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] ||
      a.booking.startTime.localeCompare(b.booking.startTime)
  )
}

function elapsedMinutes(
  since: string | null | undefined,
  now: Date
): number | null {
  if (!since) return null
  const start = Date.parse(since)
  if (Number.isNaN(start)) return null
  return Math.max(0, Math.round((now.getTime() - start) / 60_000))
}

/* ------------------------------------------------------------------ */
/* Grafik tren                                                         */
/* ------------------------------------------------------------------ */

export type TrendSummary = {
  total: number
  peak: number
  /** Tanggal dengan trip terbanyak; string kosong bila tidak ada booking. */
  peakDate: string
}

/**
 * Ringkasan teks untuk grafik. Grafik saja tidak terbaca pembaca layar, dan
 * angka terpentingnya (total dan hari tersibuk) tidak selalu terlihat dari
 * tinggi batang.
 */
export function trendSummary(
  series: readonly CustomerReportDay[]
): TrendSummary {
  let total = 0
  let peak = 0
  let peakDate = ''

  for (const day of series) {
    total += day.total
    if (day.total > peak) {
      peak = day.total
      peakDate = day.date
    }
  }

  return { total, peak, peakDate }
}
