import { Router } from 'express'
import { z } from 'zod'
import type { DashboardSurface, Role } from '@prisma/client'
import { prisma } from '../../lib/prisma'
import { parse } from '../../lib/validate'
import { badRequest, forbidden } from '../../lib/http-error'

/**
 * Susunan kartu dashboard milik akun sendiri.
 *
 * Server sengaja TIDAK memegang daftar kunci kartu: daftar itu milik klien,
 * yang tahu kartu mana yang ada di versinya. Kalau server ikut memegangnya,
 * setiap kartu baru menuntut dua tempat diubah, dan versi lama akan menolak
 * susunan yang dibuat versi baru. Yang dijaga di sini hanya bentuk dan
 * konsistensinya — termasuk bahwa kartu yang disembunyikan memang ada di
 * susunan, supaya "tampilkan lagi" selalu punya tempat untuk kembali.
 */
export const layoutsRouter = Router()

const SURFACES = ['CUSTOMER_HOME', 'STAFF_DASHBOARD'] as const

/**
 * Satu peran hanya boleh menyentuh dashboard-nya sendiri. Peran lain
 * (GATE_OFFICER, CHECKER) tidak punya dashboard berkartu, jadi daftarnya
 * kosong dan menyimpannya ditolak.
 */
const SURFACE_FOR_ROLE: Partial<Record<Role, DashboardSurface>> = {
  CUSTOMER: 'CUSTOMER_HOME',
  ADMIN: 'STAFF_DASHBOARD',
}

const keySchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-z0-9-]*$/, 'Kunci kartu hanya huruf kecil, angka, dan tanda hubung')

const layoutSchema = z
  .object({
    cardOrder: z
      .array(keySchema)
      .min(1, 'Susunan minimal satu kartu')
      .max(40, 'Susunan maksimal 40 kartu'),
    hidden: z
      .array(keySchema)
      .max(40, 'Maksimal 40 kartu disembunyikan')
      .default([]),
  })
  .refine((body) => new Set(body.cardOrder).size === body.cardOrder.length, {
    message: 'Susunan tidak boleh memuat kartu yang sama dua kali',
  })
  .refine((body) => new Set(body.hidden).size === body.hidden.length, {
    message: 'Kartu yang disembunyikan tidak boleh sama dua kali',
  })
  .refine((body) => body.hidden.every((key) => body.cardOrder.includes(key)), {
    message: 'Kartu yang disembunyikan harus ada di susunan',
  })

function parseSurface(raw: string): DashboardSurface {
  if (!(SURFACES as readonly string[]).includes(raw)) {
    throw badRequest('LAYOUT_SURFACE_UNKNOWN', 'Dashboard tidak dikenal')
  }
  return raw as DashboardSurface
}

function rowPayload(row: {
  surface: DashboardSurface
  cardOrder: string[]
  hidden: string[]
  updatedAt: Date
}) {
  return {
    surface: row.surface,
    cardOrder: row.cardOrder,
    hidden: row.hidden,
    updatedAt: row.updatedAt.toISOString(),
  }
}

layoutsRouter.get('/layouts', async (req, res, next) => {
  try {
    const surface = SURFACE_FOR_ROLE[req.user!.role]
    if (!surface) {
      res.json({ data: [] })
      return
    }
    const rows = await prisma.userDashboardLayout.findMany({
      where: { userId: req.user!.id, surface },
      orderBy: { surface: 'asc' },
    })
    res.json({ data: rows.map(rowPayload) })
  } catch (error) {
    next(error)
  }
})

layoutsRouter.put('/layouts/:surface', async (req, res, next) => {
  try {
    const surface = parseSurface(req.params.surface)
    if (SURFACE_FOR_ROLE[req.user!.role] !== surface) {
      throw forbidden('Dashboard ini bukan milik peran Anda')
    }
    const body = parse(layoutSchema, req.body, 'Susunan dashboard')
    const userId = req.user!.id

    const row = await prisma.userDashboardLayout.upsert({
      where: { userId_surface: { userId, surface } },
      create: { userId, surface, cardOrder: body.cardOrder, hidden: body.hidden },
      update: { cardOrder: body.cardOrder, hidden: body.hidden },
    })

    res.json({ data: rowPayload(row) })
  } catch (error) {
    next(error)
  }
})
