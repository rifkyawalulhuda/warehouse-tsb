import { beforeEach, describe, expect, it } from 'vitest'
import type { OutgoingMail } from '../src/lib/mailer'
import { prisma } from '../src/lib/prisma'
import { issuePasswordEmail } from '../src/lib/password-email'
import {
  createPasswordToken,
  findPasswordToken,
} from '../src/lib/password-tokens'
import { resetDatabase, seedBase } from './helpers'

describe('penerbitan email kata sandi', () => {
  let user: Awaited<ReturnType<typeof seedBase>>['customer']

  beforeEach(async () => {
    await resetDatabase(prisma)
    user = (await seedBase(prisma)).customer
  })

  it('menghapus tautan lama setelah email baru terkirim', async () => {
    const old = await createPasswordToken(user.id, 'INVITE')
    const result = await issuePasswordEmail({
      user,
      purpose: 'INVITE',
      send: async () => {},
    })
    expect(result.sent).toBe(true)
    expect(await findPasswordToken(old.token)).toBeNull()
  })

  it('mempertahankan tautan lama bila pengiriman gagal', async () => {
    const old = await createPasswordToken(user.id, 'INVITE')
    const result = await issuePasswordEmail({
      user,
      purpose: 'INVITE',
      send: async () => {
        throw new Error('resend down')
      },
    })
    expect(result.sent).toBe(false)
    expect(await findPasswordToken(old.token)).not.toBeNull()
  })

  it('mengirim tautan set-password ke email pengguna', async () => {
    let sent: OutgoingMail | undefined
    await issuePasswordEmail({
      user,
      purpose: 'RESET',
      send: async (mail) => {
        sent = mail
      },
    })

    expect(sent?.to).toBe(user.email)
    expect(sent?.text).toContain('/set-password?token=')
  })
})
