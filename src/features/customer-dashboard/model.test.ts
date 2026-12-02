import { describe, expect, it } from 'vitest'
import type { Booking, CustomerReportDay } from '@/lib/api/types'
import { actionItems, onSiteItems, trendSummary } from './model'

function booking(
  partial: Partial<Booking> & Pick<Booking, 'bookingCode'>
): Booking {
  return {
    id: partial.bookingCode,
    qrToken: `token-${partial.bookingCode}`,
    activityType: 'LOADING',
    bookingDate: '2026-11-10',
    startTime: '2026-11-10T02:00:00.000Z',
    endTime: '2026-11-10T03:00:00.000Z',
    referenceDocNo: 'DO-1',
    licensePlate: 'B 1234 XYZ',
    driverName: 'Budi',
    driverPhone: null,
    status: 'BOOKED_READY',
    lateMinutes: 0,
    blocksLocked: 2,
    processTypeId: null,
    processName: null,
    processExtraMinutes: 0,
    approvalStatus: 'NOT_REQUIRED',
    approvalDeadline: null,
    approvedAt: null,
    rejectionReason: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    customer: { id: 'c1', name: 'PT A', code: 'ACME' },
    createdBy: { id: 'u1', name: 'Sari' },
    truckType: {
      id: 1,
      truckName: 'CDD',
      durationMinutes: 60,
      blocksRequired: 2,
    },
    assignedDock: null,
    timeLog: null,
    ...partial,
  }
}

const NOW = new Date('2026-11-10T02:00:00.000Z')

describe('actionItems', () => {
  it('keeps only bookings that need something from the customer', () => {
    const items = actionItems(
      [
        booking({ bookingCode: 'READY' }),
        booking({ bookingCode: 'INCOMPLETE', status: 'BOOKED_INCOMPLETE' }),
        booking({ bookingCode: 'PENDING', approvalStatus: 'PENDING' }),
      ],
      NOW
    )

    expect(items.map((item) => item.booking.bookingCode)).toEqual([
      'INCOMPLETE',
      'PENDING',
    ])
  })

  it('labels the reason so the screen can say what is missing', () => {
    const items = actionItems(
      [
        booking({ bookingCode: 'INCOMPLETE', status: 'BOOKED_INCOMPLETE' }),
        booking({ bookingCode: 'PENDING', approvalStatus: 'PENDING' }),
      ],
      NOW
    )

    expect(
      items.find((item) => item.booking.bookingCode === 'INCOMPLETE')?.reason
    ).toBe('incomplete')
    expect(
      items.find((item) => item.booking.bookingCode === 'PENDING')?.reason
    ).toBe('approval')
  })

  it('never lists a booking that already ended, even with pending approval', () => {
    // `approval_status` tetap PENDING setelah booking batal/kedaluwarsa. Tanpa
    // saringan status terminal, booking mati muncul sebagai tugas selamanya.
    const items = actionItems(
      [
        booking({
          bookingCode: 'CANCELLED',
          status: 'CANCELLED',
          approvalStatus: 'PENDING',
        }),
        booking({
          bookingCode: 'NOSHOW',
          status: 'NO_SHOW',
          approvalStatus: 'PENDING',
        }),
      ],
      NOW
    )

    expect(items).toHaveLength(0)
  })

  it('orders by the closest deadline', () => {
    const items = actionItems(
      [
        booking({
          bookingCode: 'LATER',
          approvalStatus: 'PENDING',
          approvalDeadline: '2026-11-10T04:00:00.000Z',
        }),
        booking({
          bookingCode: 'SOONER',
          approvalStatus: 'PENDING',
          approvalDeadline: '2026-11-10T02:30:00.000Z',
        }),
      ],
      NOW
    )

    expect(items.map((item) => item.booking.bookingCode)).toEqual([
      'SOONER',
      'LATER',
    ])
    expect(items[0]!.minutesLeft).toBe(30)
  })

  it('reports a negative remainder once the deadline passed', () => {
    const items = actionItems(
      [
        booking({
          bookingCode: 'LATE',
          approvalStatus: 'PENDING',
          approvalDeadline: '2026-11-10T01:30:00.000Z',
        }),
      ],
      NOW
    )

    expect(items[0]!.minutesLeft).toBe(-30)
  })

  it('leaves the deadline empty when the server sent none', () => {
    const items = actionItems(
      [booking({ bookingCode: 'A', approvalStatus: 'PENDING' })],
      NOW
    )

    expect(items[0]!.minutesLeft).toBeNull()
  })
})

describe('onSiteItems', () => {
  it('ignores trucks that are not in the warehouse yet', () => {
    expect(onSiteItems([booking({ bookingCode: 'READY' })], NOW)).toHaveLength(
      0
    )
  })

  it('derives the phase from status and counts from the time log', () => {
    const items = onSiteItems(
      [
        booking({
          bookingCode: 'WAITING',
          status: 'CHECKED_IN_ON_TIME',
          timeLog: {
            gateInAt: '2026-11-10T01:40:00.000Z',
            dockAssignedAt: null,
            processStartedAt: null,
            processCompletedAt: null,
            vehicleCompletedAt: null,
            gateOutAt: null,
          },
        }),
        booking({
          bookingCode: 'PROCESSING',
          status: 'IN_PROGRESS',
          timeLog: {
            gateInAt: '2026-11-10T01:30:00.000Z',
            dockAssignedAt: '2026-11-10T01:35:00.000Z',
            processStartedAt: '2026-11-10T01:50:00.000Z',
            processCompletedAt: null,
            vehicleCompletedAt: null,
            gateOutAt: null,
          },
        }),
      ],
      NOW
    )

    expect(
      items.map((item) => [item.booking.bookingCode, item.phase, item.minutes])
    ).toEqual([
      ['PROCESSING', 'processing', 10],
      ['WAITING', 'waiting', 20],
    ])
  })

  it('puts working trucks before waiting ones', () => {
    const items = onSiteItems(
      [
        booking({
          bookingCode: 'WAITING',
          status: 'LATE_WAITING_LIST',
          timeLog: {
            gateInAt: '2026-11-10T01:40:00.000Z',
            dockAssignedAt: null,
            processStartedAt: null,
            processCompletedAt: null,
            vehicleCompletedAt: null,
            gateOutAt: null,
          },
        }),
        booking({ bookingCode: 'ASSIGNED', status: 'DOCK_ASSIGNED' }),
      ],
      NOW
    )

    expect(items.map((item) => item.booking.bookingCode)).toEqual([
      'ASSIGNED',
      'WAITING',
    ])
  })

  it('leaves the counter empty when the log has no matching instant', () => {
    const items = onSiteItems(
      [booking({ bookingCode: 'A', status: 'DOCK_ASSIGNED' })],
      NOW
    )

    expect(items[0]!.minutes).toBeNull()
  })
})

describe('trendSummary', () => {
  function day(date: string, total: number): CustomerReportDay {
    return {
      date,
      total,
      completed: total,
      late: 0,
      averageWaitingMinutes: 0,
      averageProcessingMinutes: 0,
      averageTurnaroundMinutes: 0,
      averageSlotUsedPercent: 0,
    }
  }

  it('totals every day and remembers the busiest one', () => {
    const summary = trendSummary([
      day('2026-11-01', 2),
      day('2026-11-02', 5),
      day('2026-11-03', 1),
    ])

    expect(summary.total).toBe(8)
    expect(summary.peak).toBe(5)
    expect(summary.peakDate).toBe('2026-11-02')
  })

  it('returns an empty peak for a window without trips', () => {
    const summary = trendSummary([day('2026-11-01', 0), day('2026-11-02', 0)])

    expect(summary.total).toBe(0)
    expect(summary.peakDate).toBe('')
  })
})
