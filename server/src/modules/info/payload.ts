import type { InfoKind, Prisma, WarehouseSetting } from '@prisma/client'
import { prisma } from '../../lib/prisma'
import { minuteToLabel } from '../../lib/time'
import { customerWarehouseRule } from '../customers/warehouses'

/**
 * Item yang boleh dilihat satu customer, dan bentuk yang dikirim ke Beranda.
 *
 * Aturannya ada di satu tempat (spec §9) karena dua rute bergantung padanya:
 * daftar item dan tanda "sudah dibaca". Kalau rute baca menilai sendiri, item
 * yang tidak tampil bisa ditandai dibaca — atau item yang tampil ditolak.
 */

export type InfoPayloadOptions = { userId: string; customerId: string | null }

/** Peringkat jenis di layar: pengumuman, jam kantor, lalu panduan. */
const KIND_RANK: Record<InfoKind, number> = {
  ANNOUNCEMENT: 0,
  HOURS: 1,
  GUIDE: 2,
}

/**
 * Empat syarat tampil, dijalankan database dengan jam server — jam perangkat
 * customer tidak bisa dipercaya untuk menentukan kapan pengumuman berlaku.
 *
 * Aturan gudang kosong berarti TIDAK DIBATASI (lihat `warehouseAllowed`), jadi
 * syarat gudang tidak dipasang sama sekali. Memasangnya sebagai
 * `warehouseId: null` justru menyembunyikan item per-gudang dari customer yang
 * berhak melihat semuanya.
 */
function visibilityWhere(warehouseRule: number[], now: Date): Prisma.InfoItemWhereInput {
  const scope: Prisma.InfoItemWhereInput[] =
    warehouseRule.length === 0
      ? []
      : [{ OR: [{ warehouseId: null }, { warehouseId: { in: warehouseRule } }] }]

  return {
    isActive: true,
    publishedAt: { lte: now },
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    ...(scope.length > 0 ? { AND: scope } : {}),
  }
}

/**
 * Urutan tampil: semat dulu, lalu jenis, lalu urutan manual, lalu yang paling
 * baru terbit. Prisma tidak bisa mengurutkan enum berdasarkan nilai peringkat,
 * jadi peringkat jenis diurutkan di sini. Papan hanya berisi belasan item —
 * satu perbandingan untuk seluruh daftar jauh lebih murah daripada
 * menambahkan kolom peringkat yang harus dijaga tetap sinkron.
 */
function sortForDisplay<
  T extends { isPinned: boolean; kind: InfoKind; sortOrder: number; publishedAt: Date; createdAt: Date },
>(items: T[]): T[] {
  return items.sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      a.sortOrder - b.sortOrder ||
      b.publishedAt.getTime() - a.publishedAt.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime()
  )
}

/** Aturan gudang customer, atau kosong (= tidak dibatasi) untuk akun tanpa customer. */
async function warehouseRuleFor(customerId: string | null): Promise<number[]> {
  return customerId ? customerWarehouseRule(customerId) : []
}

/** Id item yang terlihat customer ini, memakai aturan tampil yang sama. */
export async function visibleItemIds(options: InfoPayloadOptions): Promise<Set<string>> {
  const rows = await prisma.infoItem.findMany({
    where: visibilityWhere(await warehouseRuleFor(options.customerId), new Date()),
    select: { id: true },
  })
  return new Set(rows.map((row) => row.id))
}

const customerFields = {
  id: true,
  kind: true,
  title: true,
  body: true,
  publishedAt: true,
  expiresAt: true,
  sortOrder: true,
  isPinned: true,
  createdAt: true,
  warehouse: { select: { name: true } },
  steps: {
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, title: true, body: true, imageUrl: true, videoUrl: true },
  },
} satisfies Prisma.InfoItemSelect

export async function customerInfoItems(options: InfoPayloadOptions) {
  const userId = options.userId
  const rows = await prisma.infoItem.findMany({
    where: visibilityWhere(await warehouseRuleFor(options.customerId), new Date()),
    select: {
      ...customerFields,
      // "Sudah dibaca" milik akun ini saja; filter di query, bukan di JS,
      // supaya item yang dibaca ribuan akun tidak ikut terbaca per panggilan.
      reads: { where: { userId }, select: { readAt: true }, take: 1 },
    },
  })

  return sortForDisplay(rows).map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt,
    isPinned: row.isPinned,
    warehouseName: row.warehouse?.name ?? null,
    read: row.reads.length > 0,
    steps: row.steps,
  }))
}

export type CustomerInfoItem = Awaited<ReturnType<typeof customerInfoItems>>[number]

/**
 * Bentuk akhir respons customer.
 *
 * Jam operasional tidak disimpan di item: ia selalu datang dari Pengaturan,
 * supaya jam di kartu tidak pernah berbeda dari jam yang dipakai kuota.
 */
export function customerInfoPayload(items: CustomerInfoItem[], settings: WarehouseSetting) {
  return {
    operatingHours: {
      open: minuteToLabel(settings.operatingStartMinute),
      close: minuteToLabel(settings.operatingEndMinute),
    },
    items,
  }
}

export const adminInfoSelect = {
  id: true,
  kind: true,
  title: true,
  body: true,
  warehouseId: true,
  sortOrder: true,
  isPinned: true,
  isActive: true,
  publishedAt: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  warehouse: { select: { name: true } },
  steps: {
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, sortOrder: true, title: true, body: true, imageUrl: true, videoUrl: true },
  },
} satisfies Prisma.InfoItemSelect

/** Baris untuk layar Admin: semua item, tanpa penyaringan atau penanda baca. */
export async function adminInfoItems() {
  const rows = await prisma.infoItem.findMany({ select: adminInfoSelect })

  return sortForDisplay(rows).map(({ warehouse, ...row }) => ({
    ...row,
    warehouseName: warehouse?.name ?? null,
  }))
}

export type AdminInfoItem = Awaited<ReturnType<typeof adminInfoItems>>[number]
