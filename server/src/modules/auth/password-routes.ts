import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { hashPassword } from '../../lib/auth'
import { writeAudit } from '../../lib/audit'
import { badRequest } from '../../lib/http-error'
import { issuePasswordEmail } from '../../lib/password-email'
import { strongPasswordSchema } from '../../lib/password'
import {
  consumePasswordToken,
  findPasswordToken,
} from '../../lib/password-tokens'
import { parse } from '../../lib/validate'
import {
  forgotPasswordLimiter,
  setPasswordLimiter,
} from '../../middleware/rate-limit'

export const passwordRouter = Router()

const emailSchema = z
  .email('Format email tidak valid')
  .transform((value) => value.trim().toLowerCase())

const forgotSchema = z.object({ email: emailSchema })

const tokenSchema = z.object({
  token: z.string().min(20, 'Tautan tidak valid').max(200, 'Tautan tidak valid'),
})

const setSchema = tokenSchema.extend({ password: strongPasswordSchema })

/** `budi@x.com` → `b***@x.com`, cukup untuk dikenali pemiliknya. */
function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}***@${domain}`
}

passwordRouter.post('/forgot', forgotPasswordLimiter, async (req, res, next) => {
  try {
    const body = parse(forgotSchema, req.body, 'Email')

    const user = await prisma.user.findUnique({ where: { email: body.email } })
    if (user && user.role === 'CUSTOMER' && user.isActive) {
      await issuePasswordEmail({
        user,
        purpose: user.passwordHash === null ? 'INVITE' : 'RESET',
      })
    }

    // Respons sama untuk email tidak ada, akun nonaktif, staf, dan pengiriman
    // yang gagal: selain mencegah penebakan akun, ini juga membuat percobaan
    // ulang oleh pengguna tidak membocorkan status internal.
    res.json({ data: { ok: true } })
  } catch (error) {
    next(error)
  }
})

passwordRouter.get('/token', async (req, res, next) => {
  try {
    const query = parse(tokenSchema, req.query, 'Tautan')
    const found = await findPasswordToken(query.token)

    if (!found) {
      res.json({ data: { valid: false } })
      return
    }

    res.json({
      data: {
        valid: true,
        name: found.user.name,
        email: maskEmail(found.user.email),
        purpose: found.purpose,
      },
    })
  } catch (error) {
    next(error)
  }
})

passwordRouter.post('/set', setPasswordLimiter, async (req, res, next) => {
  try {
    const body = parse(setSchema, req.body, 'Kata sandi')
    const passwordHash = await hashPassword(body.password)
    const result = await consumePasswordToken(body.token, passwordHash)

    if (!result) {
      throw badRequest(
        'PASSWORD_TOKEN_INVALID',
        'Tautan tidak berlaku atau sudah dipakai.'
      )
    }

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: result.userId },
      select: { role: true },
    })
    await writeAudit({
      userId: result.userId,
      userRole: user.role,
      action: 'ACCOUNT_PASSWORD_CREATED',
      meta: { purpose: result.purpose },
    })

    res.json({ data: { email: result.email } })
  } catch (error) {
    next(error)
  }
})
