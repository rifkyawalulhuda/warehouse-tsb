import { beforeEach, describe, expect, it } from 'vitest'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from '../src/config/env'
import type { OutgoingMail } from '../src/lib/mailer'
import { prisma } from '../src/lib/prisma'
import { issuePasswordEmail } from '../src/lib/password-email'
import { uploadsDir } from '../src/modules/settings/uploads'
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

  it('menyisipkan logo sebagai lampiran supaya tidak bergantung pada alamat server', async () => {
    const name = 'app-logo-email-test.png'
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    await writeFile(join(uploadsDir(), name), bytes)
    await prisma.warehouseSetting.update({
      where: { id: 1 },
      data: { appLogoUrl: `/api/uploads/${name}` },
    })

    let sent: OutgoingMail | undefined
    await issuePasswordEmail({
      user,
      purpose: 'INVITE',
      send: async (mail) => {
        sent = mail
      },
    })

    expect(sent?.html).toContain('src="cid:tsb-logo"')
    expect(sent?.html).not.toContain(`src="${env.publicAppUrl}`)
    expect(sent?.attachments).toHaveLength(1)
    expect(sent?.attachments?.[0]).toMatchObject({
      filename: name,
      contentType: 'image/png',
      contentId: 'tsb-logo',
    })
    expect(
      Buffer.from(sent?.attachments?.[0]?.content ?? '', 'base64')
    ).toEqual(bytes)
  })

  it('jatuh ke URL absolut bila berkas logo tidak ada', async () => {
    await prisma.warehouseSetting.update({
      where: { id: 1 },
      data: { appLogoUrl: '/api/uploads/app-logo-tidak-ada.png' },
    })

    let sent: OutgoingMail | undefined
    await issuePasswordEmail({
      user,
      purpose: 'INVITE',
      send: async (mail) => {
        sent = mail
      },
    })

    const base = env.publicAppUrl.replace(/\/$/, '')
    expect(sent?.html).toContain(`src="${base}/api/uploads/app-logo-tidak-ada.png"`)
    expect(sent?.attachments).toBeUndefined()
  })
})
