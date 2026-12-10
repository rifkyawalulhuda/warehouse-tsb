import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma, type Tx } from '../../lib/prisma'
import { parse } from '../../lib/validate'
import { requireAuth, requireExactRole } from '../../middleware/auth'
import { revokeUserSessions } from '../auth/sessions'
import { badRequest, conflict, HttpError, notFound, tooManyRequests } from '../../lib/http-error'
import { pathParam } from '../../lib/params'
import { writeAudit } from '../../lib/audit'
import { issuePasswordEmail } from '../../lib/password-email'
import { latestPasswordToken, revokePasswordTokens } from '../../lib/password-tokens'

export const customersRouter = Router()

customersRouter.use(requireAuth)

const accountSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isActive: true,
  canApproveBooking: true,
  createdAt: true,
  passwordHash: true,
} as const

/** Jangan pernah kirim hash kata sandi ke klien; cukup status punya/tidak. */
function toAccount<T extends { passwordHash: string | null }>(row: T) {
  const { passwordHash, ...rest } = row
  return { ...rest, hasPassword: passwordHash !== null }
}

/**
 * Daftar ringkas untuk dropdown filter laporan.
 *
 * Terbuka hanya untuk peran yang memang membuka layar laporan (`/reports`):
 * ADMIN dan CHECKER. Akun CUSTOMER dan GATE_OFFICER memiliki sesi yang sah
 * tetapi tidak punya layar laporan — tanpa daftar peran di sini, `requireAuth`
 * di atasnya berubah jadi otorisasi, dan login saja cukup untuk membaca
 * direktori seluruh perusahaan beserta kode internalnya.
 */
customersRouter.get(
  '/options',
  requireExactRole('ADMIN', 'CHECKER'),
  async (_req, res, next) => {
    try {
      const customers = await prisma.customer.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      })
      res.json({ data: customers })
    } catch (error) {
      next(error)
    }
  }
)

/* ------------------------------------------------------------------ */
/* Daftar & detail                                                     */
/* ------------------------------------------------------------------ */

customersRouter.get('/', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const query = parse(
      z.object({
        q: z.string().trim().max(80).optional(),
        isActive: z.enum(['true', 'false']).optional(),
      }),
      req.query,
      'Filter customer'
    )

    const customers = await prisma.customer.findMany({
      where: {
        ...(query.isActive ? { isActive: query.isActive === 'true' } : {}),
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: 'insensitive' } },
                { code: { contains: query.q, mode: 'insensitive' } },
                { picName: { contains: query.q, mode: 'insensitive' } },
                { phone: { contains: query.q } },
              ],
            }
          : {}),
      },
      include: {
        _count: { select: { users: true, bookings: true } },
        ...warehouseInclude,
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    })

    res.json({ data: customers.map(withWarehouses) })
  } catch (error) {
    next(error)
  }
})

customersRouter.get('/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = pathParam(req, 'id')
    if (!id) throw badRequest('INVALID_ID', 'ID customer tidak valid')

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        users: {
          select: accountSelect,
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { bookings: true } },
        ...warehouseInclude,
      },
    })
    if (!customer) throw notFound('Customer tidak ditemukan')

    const { users, ...rest } = customer
    res.json({
      data: {
        ...withWarehouses(rest),
        users: users.map(toAccount),
      },
    })
  } catch (error) {
    next(error)
  }
})

/* ------------------------------------------------------------------ */
/* Kode otomatis                                                       */
/* ------------------------------------------------------------------ */

/**
 * `CUST-NNN` berikutnya.
 *
 * Memakai MAX, bukan COUNT: kalau ada customer yang dihapus, COUNT akan
 * memakai ulang nomor yang pernah dipakai — dan kode customer bisa menunjuk
 * dua entitas berbeda di riwayat percakapan dengan pelanggan.
 *
 * Dipanggil di dalam transaksi yang sama dengan INSERT agar dua permintaan
 * bersamaan tidak mendapat nomor yang sama.
 */
async function nextCustomerCode(tx: Tx): Promise<string> {
  // Perhatikan `\\D`: di dalam template literal JS, `\D` akan menjadi `D`,
  // sehingga regex-nya menghapus huruf "D" alih-alih non-digit — dan CAST
  // berikutnya gagal dengan "invalid input syntax for type integer".
  const rows = await tx.$queryRaw<Array<{ max: number | null }>>`
    SELECT MAX(NULLIF(regexp_replace(code, '\\D', '', 'g'), '')::int) AS max
    FROM customers
  `
  const next = (rows[0]?.max ?? 0) + 1
  return `CUST-${String(next).padStart(3, '0')}`
}

/* ------------------------------------------------------------------ */
/* Buat & ubah                                                         */
/* ------------------------------------------------------------------ */

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Nama perusahaan wajib diisi').max(160),
  address: z.string().trim().max(240).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  picName: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  email: z.string().trim().max(160).nullable().optional(),
  taxId: z.string().trim().max(40).nullable().optional(),
  note: z.string().trim().max(240).nullable().optional(),
  isActive: z.boolean().optional(),
  autoApproveBooking: z.boolean().optional(),
  /**
   * Gudang tempat customer boleh diberi dock. Kosong = bebas semua gudang.
   * Dibatasi 40 karena satu baris izin per gudang; di atas itu Admin hampir
   * pasti salah pilih, bukan punya 40 gudang.
   */
  warehouseIds: z.array(z.number().int().positive()).max(40).optional(),
})

/** Gudang yang boleh dipakai customer, ikut di daftar dan detail. */
const warehouseInclude = {
  warehouses: {
    select: { warehouse: { select: { id: true, name: true } } },
    orderBy: { warehouse: { name: 'asc' } },
  },
} satisfies Prisma.CustomerInclude

type CustomerWithWarehouses = Prisma.CustomerGetPayload<{
  include: typeof warehouseInclude
}>

/**
 * Ratakan relasi penghubung jadi `warehouses: [{id, name}]`.
 *
 * Prisma mengembalikan `[{ warehouse: {id, name} }]`; bentuk bertingkat itu
 * memaksa setiap pemanggil menulis `.warehouse` di mana-mana.
 */
function withWarehouses(customer: CustomerWithWarehouses) {
  const { warehouses, ...rest } = customer
  return { ...rest, warehouses: warehouses.map((row) => row.warehouse) }
}

/** Pastikan semua id gudang benar-benar ada, bukan sekadar angka. */
async function assertWarehousesExist(ids: number[] | undefined): Promise<number[]> {
  const unique = [...new Set(ids ?? [])]
  if (unique.length === 0) return []

  const found = await prisma.warehouse.findMany({
    where: { id: { in: unique } },
    select: { id: true },
  })
  if (found.length !== unique.length) {
    throw badRequest('WAREHOUSE_NOT_FOUND', 'Ada gudang yang tidak ditemukan')
  }
  return unique
}

/** Nama perusahaan unik tanpa memandang huruf besar/kecil. */
async function assertNameFree(
  name: string,
  excludeId?: string
): Promise<void> {
  const taken = await prisma.customer.findFirst({
    where: {
      name: { equals: name, mode: 'insensitive' },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  })
  if (taken) throw conflict('CUSTOMER_NAME_TAKEN', 'Nama perusahaan sudah dipakai')
}

customersRouter.post('/', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const { warehouseIds, ...body } = parse(profileSchema, req.body, 'Data customer')
    await assertNameFree(body.name)
    const warehouseIdList = await assertWarehousesExist(warehouseIds)

    const customer = await prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          ...body,
          code: await nextCustomerCode(tx),
          ...(warehouseIdList.length > 0
            ? {
                warehouses: {
                  create: warehouseIdList.map((warehouseId) => ({ warehouseId })),
                },
              }
            : {}),
        },
        include: warehouseInclude,
      })

      await writeAudit(
        {
          userId: req.user!.id,
          userRole: req.user!.role,
          action: 'CUSTOMER_CREATED',
          meta: { customerId: created.id, name: created.name, code: created.code },
        },
        tx
      )

      if (warehouseIdList.length > 0) {
        await writeAudit(
          {
            userId: req.user!.id,
            userRole: req.user!.role,
            action: 'CUSTOMER_WAREHOUSES_CHANGED',
            meta: { customerId: created.id, warehouseIds: warehouseIdList },
          },
          tx
        )
      }

      return created
    })

    res.status(201).json({ data: withWarehouses(customer) })
  } catch (error) {
    next(error)
  }
})

customersRouter.patch('/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = pathParam(req, 'id')
    if (!id) throw badRequest('INVALID_ID', 'ID customer tidak valid')

    const parsed = parse(profileSchema.partial(), req.body, 'Data customer')
    if (Object.keys(parsed).length === 0) {
      throw badRequest('NO_CHANGES', 'Tidak ada perubahan')
    }

    const { warehouseIds, ...body } = parsed
    const existing = await prisma.customer.findUnique({ where: { id } })
    if (!existing) throw notFound('Customer tidak ditemukan')
    if (body.name !== undefined) await assertNameFree(body.name, id)
    const warehouseIdList =
      warehouseIds === undefined ? undefined : await assertWarehousesExist(warehouseIds)

    const approvalChanged =
      body.autoApproveBooking !== undefined &&
      body.autoApproveBooking !== existing.autoApproveBooking
    const deactivated = body.isActive === false && existing.isActive

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.customer.update({
        where: { id },
        data: body,
        include: warehouseInclude,
      })

      // Izin gudang diganti seluruhnya, bukan ditambal: satu permintaan
      // membawa daftar lengkap, jadi menghapus centang cukup tanpa endpoint
      // terpisah untuk membuang satu baris.
      if (warehouseIdList !== undefined) {
        await tx.customerWarehouse.deleteMany({ where: { customerId: id } })
        if (warehouseIdList.length > 0) {
          await tx.customerWarehouse.createMany({
            data: warehouseIdList.map((warehouseId) => ({ customerId: id, warehouseId })),
          })
        }
      }

      await writeAudit(
        {
          userId: req.user!.id,
          userRole: req.user!.role,
          action: deactivated ? 'CUSTOMER_DEACTIVATED' : 'CUSTOMER_UPDATED',
          meta: { customerId: id, fields: Object.keys(parsed) },
        },
        tx
      )

      if (warehouseIdList !== undefined) {
        await writeAudit(
          {
            userId: req.user!.id,
            userRole: req.user!.role,
            action: 'CUSTOMER_WAREHOUSES_CHANGED',
            meta: { customerId: id, warehouseIds: warehouseIdList },
          },
          tx
        )
      }

      if (approvalChanged) {
        await writeAudit(
          {
            userId: req.user!.id,
            userRole: req.user!.role,
            action: 'CUSTOMER_APPROVAL_FLAG_CHANGED',
            meta: { customerId: id, autoApproveBooking: body.autoApproveBooking },
          },
          tx
        )
      }

      return result
    })

    res.json({ data: withWarehouses(updated) })
  } catch (error) {
    next(error)
  }
})

/* ------------------------------------------------------------------ */
/* Hapus                                                               */
/* ------------------------------------------------------------------ */

customersRouter.delete('/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = pathParam(req, 'id')
    if (!id) throw badRequest('INVALID_ID', 'ID customer tidak valid')

    const existing = await prisma.customer.findUnique({
      where: { id },
      include: { _count: { select: { users: true, bookings: true } } },
    })
    if (!existing) throw notFound('Customer tidak ditemukan')

    // Hapus hanya bila benar-benar kosong. Menghapus customer yang punya
    // booking akan memutus riwayat laporan; nonaktifkan saja.
    if (existing._count.bookings > 0) {
      throw conflict(
        'CUSTOMER_IN_USE',
        `Customer ini punya ${existing._count.bookings} booking. Nonaktifkan saja agar riwayat tetap utuh.`
      )
    }
    if (existing._count.users > 0) {
      throw conflict(
        'CUSTOMER_IN_USE',
        `Customer ini masih punya ${existing._count.users} akun login. Hapus atau pindahkan akunnya dulu.`
      )
    }

    await prisma.$transaction(async (tx) => {
      await tx.customer.delete({ where: { id } })
      await writeAudit(
        {
          userId: req.user!.id,
          userRole: req.user!.role,
          action: 'CUSTOMER_DELETED',
          meta: { customerId: id, name: existing.name, code: existing.code },
        },
        tx
      )
    })

    res.json({ data: { id, deleted: true } })
  } catch (error) {
    next(error)
  }
})

/* ------------------------------------------------------------------ */
/* Akun login milik customer                                           */
/* ------------------------------------------------------------------ */

const accountCreateSchema = z.object({
  name: z.string().trim().min(2, 'Nama wajib diisi').max(120),
  email: z.email('Format email tidak valid').transform((v) => v.trim().toLowerCase()),
  phone: z.string().trim().max(24).optional(),
})

customersRouter.post(
  '/:id/users',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = pathParam(req, 'id')
      if (!id) throw badRequest('INVALID_ID', 'ID customer tidak valid')

      const body = parse(accountCreateSchema, req.body, 'Akun customer')
      const customer = await prisma.customer.findUnique({
        where: { id },
        select: { id: true, name: true, isActive: true },
      })
      if (!customer) throw notFound('Customer tidak ditemukan')
      if (!customer.isActive) {
        throw conflict(
          'CUSTOMER_INACTIVE',
          'Customer sedang nonaktif. Aktifkan dulu sebelum menambah akun.'
        )
      }

      const exists = await prisma.user.findUnique({ where: { email: body.email } })
      if (exists) throw conflict('EMAIL_TAKEN', 'Email sudah dipakai akun lain')

      const user = await prisma.user.create({
        data: {
          name: body.name,
          email: body.email,
          phone: body.phone,
          role: 'CUSTOMER',
          customerId: id,
          passwordHash: null,
        },
        select: accountSelect,
      })

      const issued = await issuePasswordEmail({ user, purpose: 'INVITE' })

      await writeAudit({
        userId: req.user!.id,
        userRole: req.user!.role,
        action: 'CUSTOMER_ACCOUNT_INVITED',
        meta: {
          customerId: id,
          userId: user.id,
          email: user.email,
          emailSent: issued.sent,
        },
      })

      res
        .status(201)
        .json({ data: { ...toAccount(user), invitationSent: issued.sent } })
    } catch (error) {
      next(error)
    }
  }
)

const accountUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    /// Email adalah identitas login. Dinormalkan sama seperti saat akun dibuat.
    /// Tidak bisa dikosongkan: akun tanpa email tidak bisa masuk lagi.
    email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Format email tidak valid')
      .optional(),
    phone: z.string().trim().max(24).nullable().optional(),
    isActive: z.boolean().optional(),
    /// Tetap diterima skema supaya permintaan seperti ini bisa ditolak dengan
    /// pesan yang jelas, bukan diam-diam diabaikan. Nilainya tidak pernah
    /// ditulis: hak approve tidak berlaku bagi akun customer.
    canApproveBooking: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan')

customersRouter.patch(
  '/:id/users/:userId',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = pathParam(req, 'id')
      const userId = pathParam(req, 'userId')
      if (!id || !userId) throw badRequest('INVALID_ID', 'ID tidak valid')

      // Kata sandi customer tidak pernah ditetapkan dari layar Admin. Ditolak
      // sebelum validasi lain agar isian lain dalam permintaan yang sama tidak
      // ikut tersimpan saat Admin salah mengira bisa mengganti kata sandi.
      if (req.body && typeof req.body === 'object' && 'password' in req.body) {
        throw badRequest(
          'PASSWORD_VIA_INVITATION',
          'Kata sandi customer tidak diubah dari sini. Kirim tautan reset.'
        )
      }

      const body = parse(accountUpdateSchema, req.body, 'Akun customer')

      // Hak menyetujui booking membuka antrean semua customer, jadi tidak
      // pernah boleh menempel pada akun customer. Menolak di sini — bukan
      // diam-diam mengabaikan — supaya pemanggil API tahu flag itu tidak
      // berlaku; staf yang butuh flag diatur lewat Master Data Pengguna.
      if (body.canApproveBooking !== undefined) {
        throw badRequest(
          'FLAG_NOT_APPLICABLE',
          'Akun customer tidak bisa diberi hak menyetujui booking'
        )
      }

      const user = await prisma.user.findFirst({
        where: { id: userId, customerId: id },
      })
      if (!user) throw notFound('Akun tidak ditemukan pada customer ini')

      // Email tidak berubah tidak boleh ditolak sebagai "sudah dipakai" oleh
      // akun ini sendiri: layar mengirim seluruh isian setiap kali menyimpan.
      const emailChanged = body.email !== undefined && body.email !== user.email
      if (emailChanged) {
        const taken = await prisma.user.findUnique({ where: { email: body.email } })
        if (taken) throw conflict('EMAIL_TAKEN', 'Email sudah dipakai akun lain')
      }

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.user.update({
          where: { id: userId },
          data: {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(emailChanged ? { email: body.email } : {}),
            ...(body.phone !== undefined ? { phone: body.phone } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          },
          select: accountSelect,
        })

        // Tautan undangan/reset menunjuk identitas login lama atau akun yang
        // sudah dimatikan; keduanya tidak boleh tetap bisa dipakai.
        if (emailChanged || body.isActive === false) {
          await revokePasswordTokens(userId, tx)
        }

        // Akun yang dimatikan memutus sesi lama akun ini.
        if (body.isActive === false) {
          await revokeUserSessions(tx, userId)
        }

        // Email adalah identitas login; perubahannya dicatat terpisah dari
        // flag approve supaya audit menjawab "akun ini bisa masuk pakai apa".
        if (emailChanged) {
          await writeAudit(
            {
              userId: req.user!.id,
              userRole: req.user!.role,
              action: 'USER_ACCESS_CHANGED',
              meta: {
                targetUserId: userId,
                emailFrom: user.email,
                emailTo: result.email,
              },
            },
            tx
          )
        }

        return result
      })

      res.json({ data: toAccount(updated) })
    } catch (error) {
      next(error)
    }
  }
)

/** Ambil akun milik customer ini, atau 404. Dipakai aksi undangan/reset. */
async function customerAccount(customerId: string, userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, customerId },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      isActive: true,
    },
  })
  if (!user) throw notFound('Akun tidak ditemukan pada customer ini')
  return user
}

/**
 * Satu email per menit per akun.
 *
 * Tanpa jeda, tombol "kirim ulang" yang ditekan berkali-kali akan membuat
 * kotak masuk customer dibanjiri tautan yang semuanya hampir sama; tautan
 * yang terakhir menang, tetapi yang sebelumnya sempat dibuka tetap membingungkan.
 */
async function assertInviteCooldown(userId: string): Promise<void> {
  const latest = await latestPasswordToken(userId)
  if (latest && Date.now() - latest.createdAt.getTime() < 60_000) {
    throw tooManyRequests('INVITE_COOLDOWN', 'Tunggu 60 detik sebelum mengirim lagi.')
  }
}

customersRouter.post(
  '/:id/users/:userId/invitation',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = pathParam(req, 'id')
      const userId = pathParam(req, 'userId')
      if (!id || !userId) throw badRequest('INVALID_ID', 'ID tidak valid')

      const user = await customerAccount(id, userId)
      if (user.passwordHash !== null) {
        throw conflict(
          'ACCOUNT_ALREADY_ACTIVE',
          'Akun ini sudah punya kata sandi. Kirim tautan reset bila perlu.'
        )
      }
      if (!user.isActive) {
        throw conflict('ACCOUNT_INACTIVE', 'Akun sedang nonaktif. Aktifkan dulu.')
      }

      await assertInviteCooldown(userId)
      const issued = await issuePasswordEmail({ user, purpose: 'INVITE' })
      if (!issued.sent) {
        throw new HttpError(
          502,
          'EMAIL_SEND_FAILED',
          'Email undangan gagal dikirim. Coba lagi sebentar lagi.'
        )
      }

      await writeAudit({
        userId: req.user!.id,
        userRole: req.user!.role,
        action: 'CUSTOMER_ACCOUNT_INVITE_RESENT',
        meta: { customerId: id, userId: user.id, email: user.email },
      })

      res.json({ data: { sent: true } })
    } catch (error) {
      next(error)
    }
  }
)

customersRouter.post(
  '/:id/users/:userId/password-reset',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = pathParam(req, 'id')
      const userId = pathParam(req, 'userId')
      if (!id || !userId) throw badRequest('INVALID_ID', 'ID tidak valid')

      const user = await customerAccount(id, userId)
      if (user.passwordHash === null) {
        throw conflict(
          'ACCOUNT_NOT_ACTIVE',
          'Akun ini belum membuat kata sandi. Kirim undangan, bukan tautan reset.'
        )
      }
      if (!user.isActive) {
        throw conflict('ACCOUNT_INACTIVE', 'Akun sedang nonaktif. Aktifkan dulu.')
      }

      await assertInviteCooldown(userId)
      const issued = await issuePasswordEmail({ user, purpose: 'RESET' })
      if (!issued.sent) {
        throw new HttpError(
          502,
          'EMAIL_SEND_FAILED',
          'Email tautan reset gagal dikirim. Coba lagi sebentar lagi.'
        )
      }

      await writeAudit({
        userId: req.user!.id,
        userRole: req.user!.role,
        action: 'CUSTOMER_ACCOUNT_RESET_SENT',
        meta: { customerId: id, userId: user.id, email: user.email },
      })

      res.json({ data: { sent: true } })
    } catch (error) {
      next(error)
    }
  }
)

/** Dipakai tempat lain untuk memastikan customer ada dan aktif. */
export async function assertActiveCustomer(customerId: string | null): Promise<void> {
  if (!customerId) {
    throw badRequest(
      'CUSTOMER_REQUIRED',
      'Akun ini belum terhubung ke customer. Hubungi Admin gudang.'
    )
  }
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { isActive: true },
  })
  if (!customer) throw notFound('Customer tidak ditemukan')
  if (!customer.isActive) {
    throw conflict('CUSTOMER_INACTIVE', 'Akun customer ini sedang nonaktif.')
  }
}

export type CustomerWithCounts = Prisma.CustomerGetPayload<{
  include: { _count: { select: { users: true; bookings: true } } }
}>
