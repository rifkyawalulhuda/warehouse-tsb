const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()

/**
 * Membandingkan kolom yang dideklarasikan `schema.prisma` dengan kolom yang
 * benar-benar ada di database.
 *
 * Ada karena `prisma migrate deploy` hanya mencocokkan NAMA migrasi di
 * `_prisma_migrations`, bukan DDL-nya: baris migrasi yang tercatat "applied"
 * tanpa kolomnya akan dilaporkan "up to date" dan baru terlihat sebagai P2022
 * saat aplikasi berjalan.
 */
async function main() {
  const required = {
    warehouses: ['map_image_url', 'map_points_stale'],
    docks: ['map_x', 'map_y'],
    bookings: ['block_starts'],
  }

  const rows = await prisma.$queryRawUnsafe(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public'`
  )
  const present = new Set(rows.map((row) => `${row.table_name}.${row.column_name}`))

  const missing = []
  for (const [table, columns] of Object.entries(required)) {
    for (const column of columns) {
      if (!present.has(`${table}.${column}`)) missing.push(`${table}.${column}`)
    }
  }

  if (missing.length) {
    console.error('Kolom yang dideklarasikan schema tetapi tidak ada di database:')
    for (const column of missing) console.error(`  - ${column}`)
    console.error(
      '\n`prisma migrate deploy` TIDAK akan memperbaikinya bila baris migrasinya ' +
        'sudah tercatat. Terapkan DDL-nya manual (semua migrasi memakai IF NOT EXISTS).'
    )
    process.exitCode = 1
    return
  }

  console.log('Database memiliki semua kolom yang dideklarasikan schema.')
}

main()
  .catch((error) => {
    console.error('FAILED:', error.message)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
