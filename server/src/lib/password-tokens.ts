import { createHash, randomBytes } from 'node:crypto'
import type { Role } from '@prisma/client'
import { prisma } from './prisma'
import { revokeUserSessions } from '../modules/auth/sessions'

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const RESET_TTL_MS = 60 * 60 * 1000

export type PasswordTokenPurpose = 'INVITE' | 'RESET'

export type FoundPasswordToken = {
  id: string
  userId: string
  purpose: PasswordTokenPurpose
  expiresAt: Date
  usedAt: Date | null
  user: {
    id: string
    name: string
    email: string
    role: Role
    isActive: boolean
    customerId: string | null
  }
}

type DbClient = Pick<typeof prisma, 'passwordToken'>

export function generatePasswordToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashPasswordToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createPasswordToken(
  userId: string,
  purpose: PasswordTokenPurpose,
  now: Date = new Date()
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const token = generatePasswordToken()
  const expiresAt = new Date(
    now.getTime() + (purpose === 'INVITE' ? INVITE_TTL_MS : RESET_TTL_MS)
  )

  const row = await prisma.passwordToken.create({
    data: {
      userId,
      purpose,
      tokenHash: hashPasswordToken(token),
      expiresAt,
    },
  })

  return { id: row.id, token, expiresAt }
}

export async function findPasswordToken(
  token: string,
  now: Date = new Date()
): Promise<FoundPasswordToken | null> {
  const row = await prisma.passwordToken.findUnique({
    where: { tokenHash: hashPasswordToken(token) },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          customerId: true,
        },
      },
    },
  })

  if (!row || row.usedAt || row.expiresAt <= now || !row.user.isActive) {
    return null
  }

  return row
}

export async function consumePasswordToken(
  token: string,
  passwordHash: string,
  now: Date = new Date()
): Promise<{ userId: string; email: string; purpose: PasswordTokenPurpose } | null> {
  const tokenHash = hashPasswordToken(token)

  return prisma.$transaction(async (tx) => {
    const row = await tx.passwordToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true, isActive: true },
        },
      },
    })

    if (!row || row.usedAt || row.expiresAt <= now || !row.user.isActive) {
      return null
    }

    const claimed = await tx.passwordToken.updateMany({
      where: {
        id: row.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    })
    if (claimed.count !== 1) return null

    await tx.user.update({
      where: { id: row.userId },
      data: { passwordHash },
    })
    await tx.passwordToken.deleteMany({
      where: { userId: row.userId, id: { not: row.id } },
    })
    await revokeUserSessions(tx, row.userId)

    return { userId: row.userId, email: row.user.email, purpose: row.purpose }
  })
}

export async function revokePasswordTokens(
  userId: string,
  db: DbClient = prisma
): Promise<void> {
  await db.passwordToken.deleteMany({ where: { userId, usedAt: null } })
}

export async function deleteOtherPasswordTokens(
  userId: string,
  keepId: string,
  db: DbClient = prisma
): Promise<void> {
  await db.passwordToken.deleteMany({
    where: { userId, id: { not: keepId } },
  })
}

export async function deletePasswordToken(id: string): Promise<void> {
  await prisma.passwordToken.deleteMany({ where: { id } })
}

export async function latestPasswordToken(userId: string) {
  return prisma.passwordToken.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  })
}

export async function prunePasswordTokens(
  now: Date = new Date()
): Promise<number> {
  const { count } = await prisma.passwordToken.deleteMany({
    where: { expiresAt: { lt: now } },
  })
  return count
}
