import { env } from '../config/env'
import { readInlineLogo } from './email-logo'
import { buildPasswordEmail } from './email-templates'
import { sendMail, type OutgoingMail } from './mailer'
import {
  createPasswordToken,
  deleteOtherPasswordTokens,
  deletePasswordToken,
  type PasswordTokenPurpose,
} from './password-tokens'
import { prisma } from './prisma'

type PasswordEmailUser = {
  id: string
  name: string
  email: string
}

type IssuePasswordEmailInput = {
  user: PasswordEmailUser
  purpose: PasswordTokenPurpose
  send?: (mail: OutgoingMail) => Promise<void>
  now?: Date
}

/**
 * Membuat tautan kata sandi dan mengirimnya.
 *
 * Token lama baru dihapus setelah email baru benar-benar terkirim: kalau
 * Resend sedang gagal, tautan yang mungkin sudah dipegang pengguna tetap
 * hidup. Token baru yang gagal terkirim selalu dihapus agar tidak ada tautan
 * yatim yang tidak pernah sampai ke siapa pun.
 */
export async function issuePasswordEmail(
  input: IssuePasswordEmailInput
): Promise<{ sent: boolean; expiresAt: Date }> {
  const setting = await prisma.warehouseSetting.findUnique({ where: { id: 1 } })
  const appName = setting?.appName || 'Warehouse TSB'
  const publicAppUrl = env.publicAppUrl.replace(/\/$/, '')
  const { id, token, expiresAt } = await createPasswordToken(
    input.user.id,
    input.purpose,
    input.now
  )

  const logoUrl = setting?.appLogoUrl
  const absoluteLogoUrl = logoUrl
    ? logoUrl.startsWith('/')
      ? `${publicAppUrl}${logoUrl}`
      : logoUrl
    : null
  // Lampiran `cid:` diutamakan supaya logo tampil walau alamat publik belum
  // bisa dijangkau penerima; URL biasa hanya cadangan.
  const inlineLogo = await readInlineLogo(logoUrl)

  const mail = buildPasswordEmail({
    to: input.user.email,
    purpose: input.purpose,
    name: input.user.name,
    link: `${publicAppUrl}/set-password?token=${token}`,
    appName,
    logoUrl: inlineLogo ? inlineLogo.cid : absoluteLogoUrl,
    footerCompany: setting?.footerCompany,
    footerLocation: setting?.footerLocation,
  })
  if (inlineLogo) mail.attachments = [inlineLogo.attachment]

  try {
    await (input.send ?? sendMail)(mail)
  } catch (error) {
    await deletePasswordToken(id)
    // eslint-disable-next-line no-console
    console.error('[mail] gagal mengirim email kata sandi', error)
    return { sent: false, expiresAt }
  }

  await deleteOtherPasswordTokens(input.user.id, id)
  return { sent: true, expiresAt }
}
