import { env } from '../config/env'

export type MailAttachment = {
  filename: string
  /** Isi berkas dalam base64, sesuai permintaan API Resend. */
  content: string
  contentType: string
  /** Dirujuk dari HTML sebagai `cid:<contentId>`. */
  contentId: string
}

export type OutgoingMail = {
  to: string
  subject: string
  html: string
  text: string
  attachments?: MailAttachment[]
}

export type SentMail = OutgoingMail

export class EmailSendError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmailSendError'
  }
}

const MAX_OUTBOX = 50
const outbox: SentMail[] = []

/** Email tes tidak keluar ke jaringan; tes membacanya dari sini. */
export function getSentMails(): readonly SentMail[] {
  return outbox
}

export function clearMailOutbox(): void {
  outbox.length = 0
}

function resendErrorMessage(body: string): string {
  try {
    const parsed: unknown = JSON.parse(body)
    if (
      parsed &&
      typeof parsed === 'object' &&
      'message' in parsed &&
      typeof parsed.message === 'string'
    ) {
      return parsed.message
    }
  } catch {
    // Bukan JSON; pakai badan respons apa adanya.
  }
  return body
}

/**
 * Badan permintaan ke API Resend, dipisah dari `sendMail` supaya bentuknya
 * (terutama lampiran `content_id`) bisa diuji tanpa memanggil jaringan.
 */
export function resendPayload(mail: OutgoingMail) {
  return {
    from: env.mail.from,
    to: [mail.to],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    ...(env.mail.replyTo ? { reply_to: env.mail.replyTo } : {}),
    ...(mail.attachments?.length
      ? {
          attachments: mail.attachments.map((item) => ({
            filename: item.filename,
            content: item.content,
            content_type: item.contentType,
            content_id: item.contentId,
          })),
        }
      : {}),
  }
}

export async function sendMail(mail: OutgoingMail): Promise<void> {
  if (env.nodeEnv === 'test') {
    outbox.push(mail)
    if (outbox.length > MAX_OUTBOX) outbox.shift()
    return
  }

  // Tanpa kunci di pengembangan, tautan dicetak ke log supaya alur undangan
  // tetap bisa dicoba tanpa akun Resend. Produksi menolak start tanpa kunci.
  if (!env.mail.resendApiKey) {
    // Satu-satunya cara memberi tahu pengembang lokal ke mana tautan undangan
    // pergi saat email tidak dikirim.
    // eslint-disable-next-line no-console
    console.info('[mail] ke=%s subjek=%s\n%s', mail.to, mail.subject, mail.text)
    return
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.mail.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(resendPayload(mail)),
    signal: AbortSignal.timeout(10_000),
  })

  if (!response.ok) {
    const body = await response.text()
    throw new EmailSendError(
      `Resend ${response.status}: ${resendErrorMessage(body)}`
    )
  }
}
