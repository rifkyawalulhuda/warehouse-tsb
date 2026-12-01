import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { requireAuth, requireExactRole, requireRole } from '../../middleware/auth'
import { forbidden, notFound } from '../../lib/http-error'
import { parse } from '../../lib/validate'
import { customerWarehouseRule, warehouseAllowed } from '../customers/warehouses'
import { deriveDockState, OCCUPYING_STATUSES } from './derive'
import { readMapAnnotations, readMapPinScale } from '../master/map'

export const mapRouter = Router()

mapRouter.use(requireAuth)

const warehouseIdParam = z.object({ warehouseId: z.coerce.number().int().positive() })

/** Booking yang menempati dock, dipilih terpisah per kebutuhan tiap peran. */
const occupyingBooking = {
  where: { status: { in: OCCUPYING_STATUSES } },
  orderBy: { startTime: 'asc' as const },
  take: 1,
}

/**
 * Denah + status hidup semua dock satu gudang, untuk layar operasional.
 *
 * Admin dan Checker melihat detail truk; keduanya memang mengurus antrean yang
 * sama. Yang tidak ada di sini: `qrToken` dan data pribadi supir yang tidak
 * dipakai panel — peta bukan tempat menyimpan salinan tiket.
 */
mapRouter.get('/ops/:warehouseId', requireRole('CHECKER'), async (req, res, next) => {
  try {
    const { warehouseId } = parse(warehouseIdParam, req.params, 'Parameter gudang')

    const warehouse = await prisma.warehouse.findUnique({
      where: { id: warehouseId },
      select: { id: true, name: true, mapImageUrl: true, mapPointsStale: true, mapAnnotations: true, mapPinScale: true },
    })
    if (!warehouse) throw notFound('Gudang tidak ditemukan')

    const docks = await prisma.dock.findMany({
      where: { warehouseId },
      orderBy: { dockCode: 'asc' },
      select: {
        id: true,
        dockCode: true,
        areaName: true,
        allowedActivity: true,
        currentStatus: true,
        mapX: true,
        mapY: true,
        bookings: {
          ...occupyingBooking,
          select: {
            id: true,
            bookingCode: true,
            licensePlate: true,
            driverName: true,
            driverPhone: true,
            activityType: true,
            status: true,
            startTime: true,
            endTime: true,
            customer: { select: { name: true } },
            truckType: { select: { truckName: true } },
            timeLog: { select: { dockAssignedAt: true, processStartedAt: true } },
          },
        },
      },
    })

    res.json({
      data: {
        warehouse: { id: warehouse.id, name: warehouse.name },
        mapImageUrl: warehouse.mapImageUrl,
        mapPointsStale: warehouse.mapPointsStale,
        annotations: readMapAnnotations(warehouse.mapAnnotations),
        pinScale: readMapPinScale(warehouse.mapPinScale),
        docks: docks.map((dock) => {
          const live = dock.bookings[0] ?? null
          return {
            id: dock.id,
            dockCode: dock.dockCode,
            areaName: dock.areaName,
            allowedActivity: dock.allowedActivity,
            x: dock.mapX,
            y: dock.mapY,
            state: deriveDockState(dock.currentStatus, live?.id ?? null),
            maintenance: dock.currentStatus === 'MAINTENANCE',
            booking: live
              ? {
                  id: live.id,
                  bookingCode: live.bookingCode,
                  licensePlate: live.licensePlate,
                  driverName: live.driverName,
                  driverPhone: live.driverPhone,
                  activityType: live.activityType,
                  status: live.status,
                  customerName: live.customer.name,
                  truckName: live.truckType.truckName,
                  startTime: live.startTime,
                  endTime: live.endTime,
                  dockAssignedAt: live.timeLog?.dockAssignedAt ?? null,
                  processStartedAt: live.timeLog?.processStartedAt ?? null,
                }
              : null,
          }
        }),
      },
    })
  } catch (error) {
    next(error)
  }
})

/**
 * Daftar gudang yang boleh dilihat customer ini, untuk pemilih di halaman peta.
 *
 * Daftarnya disaring di server, bukan di klien: mengirim semua gudang lalu
 * menyembunyikan sebagian hanya memindahkan kebocoran ke payload.
 */
mapRouter.get('/', requireExactRole('CUSTOMER'), async (req, res, next) => {
  try {
    const customerId = req.user?.customerId
    if (!customerId) throw forbidden('Akun ini belum terhubung ke customer')

    const rule = await customerWarehouseRule(customerId)
    const warehouses = await prisma.warehouse.findMany({
      where: {
        isActive: true,
        ...(rule.length > 0 ? { id: { in: rule } } : {}),
      },
      orderBy: { id: 'asc' },
      select: { id: true, name: true, mapImageUrl: true },
    })

    res.json({
      data: warehouses.map((warehouse) => ({
        id: warehouse.id,
        name: warehouse.name,
        hasMap: warehouse.mapImageUrl !== null,
      })),
    })
  } catch (error) {
    next(error)
  }
})

/**
 * Denah yang sama untuk Customer, dengan satu perbedaan yang menentukan:
 * dock yang bukan miliknya tidak membawa identitas siapa pun.
 *
 * Customer memang boleh tahu dock mana sedang sibuk — itu yang membuat peta
 * berguna — tetapi plat nomor dan nama supir customer lain adalah data
 * pesaingnya, bukan informasi operasional. Karena itu payload ini sengaja
 * dibangun dari nol, bukan dengan menyaring payload staf: menyaring berarti
 * satu field baru di select staf otomatis bocor ke sini.
 */
mapRouter.get('/:warehouseId', requireExactRole('CUSTOMER'), async (req, res, next) => {
  try {
    const { warehouseId } = parse(warehouseIdParam, req.params, 'Parameter gudang')

    const customerId = req.user?.customerId
    if (!customerId) throw forbidden('Akun ini belum terhubung ke customer')

    const rule = await customerWarehouseRule(customerId)
    if (!warehouseAllowed(rule, warehouseId)) throw forbidden()

    const warehouse = await prisma.warehouse.findUnique({
      where: { id: warehouseId },
      select: { id: true, name: true, mapImageUrl: true, mapAnnotations: true, mapPinScale: true },
    })
    if (!warehouse) throw notFound('Gudang tidak ditemukan')

    const docks = await prisma.dock.findMany({
      where: { warehouseId },
      orderBy: { dockCode: 'asc' },
      select: {
        dockCode: true,
        areaName: true,
        currentStatus: true,
        mapX: true,
        mapY: true,
        bookings: {
          ...occupyingBooking,
          select: {
            id: true,
            bookingCode: true,
            customerId: true,
            activityType: true,
            status: true,
          },
        },
      },
    })

    res.json({
      data: {
        warehouse: { id: warehouse.id, name: warehouse.name },
        mapImageUrl: warehouse.mapImageUrl,
        annotations: readMapAnnotations(warehouse.mapAnnotations),
        pinScale: readMapPinScale(warehouse.mapPinScale),
        docks: docks.map((dock) => {
          const live = dock.bookings[0] ?? null
          const mine = live !== null && live.customerId === customerId
          return {
            dockCode: dock.dockCode,
            areaName: dock.areaName,
            x: dock.mapX,
            y: dock.mapY,
            state: deriveDockState(dock.currentStatus, live?.id ?? null),
            maintenance: dock.currentStatus === 'MAINTENANCE',
            mine,
            // Hanya milik sendiri yang membawa kode booking; milik orang lain
            // cukup "sedang dipakai".
            bookingCode: mine ? live.bookingCode : null,
            activityType: live?.activityType ?? null,
            status: mine ? live.status : null,
          }
        }),
      },
    })
  } catch (error) {
    next(error)
  }
})
