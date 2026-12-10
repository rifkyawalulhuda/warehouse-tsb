import type { OutgoingMail } from './mailer'

export type PasswordEmailPurpose = 'INVITE' | 'RESET'

export type PasswordEmailInput = {
  to: string
  purpose: PasswordEmailPurpose
  name: string
  link: string
  appName: string
  /** URL absolut atau acuan `cid:` untuk logo yang dilampirkan. */
  logoUrl: string | null
  footerCompany?: string | null
  footerLocation?: string | null
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function headerValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

/** Email kata sandi: satu tombol, satu tautan cadangan, teks selalu tersedia. */
export function buildPasswordEmail(input: PasswordEmailInput): OutgoingMail {
  const invite = input.purpose === 'INVITE'
  const subject = `${invite ? 'Buat kata sandi akun' : 'Atur ulang kata sandi akun'} ${headerValue(input.appName)}`
  const action = invite ? 'Buat kata sandi' : 'Atur ulang kata sandi'
  const heading = invite
    ? `Buat kata sandi akun ${input.appName}`
    : `Atur ulang kata sandi akun ${input.appName}`
  const bodyIntro = invite
    ? `Akun ${input.appName} Anda sudah dibuat. Buat kata sandi terlebih dahulu sebelum masuk.`
    : `Kami menerima permintaan untuk mengatur ulang kata sandi akun ${input.appName} Anda.`

  const text = [
    heading,
    '',
    `Halo ${input.name},`,
    '',
    bodyIntro,
    '',
    input.link,
    '',
    invite
      ? 'Tautan ini hanya bisa dipakai sekali. Jika Anda tidak mengenal akun ini, abaikan email ini.'
      : 'Tautan ini hanya bisa dipakai sekali. Jika Anda tidak meminta pengaturan ulang, abaikan email ini; kata sandi lama tetap berlaku.',
  ].join('\n')

  const logo = input.logoUrl
    ? `<img src="${escapeHtml(input.logoUrl)}" alt="${escapeHtml(input.appName)}" width="40" height="40" style="display:block;border-radius:8px;margin-bottom:16px" />`
    : ''

  const footerLines = [input.footerCompany, input.footerLocation]
    .filter((line): line is string => Boolean(line))
    .map((line) => `<div>${escapeHtml(line)}</div>`)
    .join('')

  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px 12px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border-collapse:collapse;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px">
            <tr>
              <td style="padding:32px">
                ${logo}
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escapeHtml(heading)}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6">Halo ${escapeHtml(input.name)},</p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6">${escapeHtml(bodyIntro)}</p>
                <a href="${escapeHtml(input.link)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0f172a;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${action}</a>
                <p style="margin:24px 0 8px;font-size:13px;line-height:1.6;color:#475569">Jika tombol tidak berfungsi, salin tautan berikut ke peramban:</p>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.6;word-break:break-all"><a href="${escapeHtml(input.link)}" style="color:#0f172a">${escapeHtml(input.link)}</a></p>
                <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#475569">${invite ? 'Tautan ini hanya bisa dipakai sekali. Jika Anda tidak mengenal akun ini, abaikan email ini.' : 'Tautan ini hanya bisa dipakai sekali. Jika Anda tidak meminta pengaturan ulang, abaikan email ini; kata sandi lama tetap berlaku.'}</p>
              </td>
            </tr>
            ${
              footerLines
                ? `<tr><td style="padding:16px 32px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b">${footerLines}</td></tr>`
                : ''
            }
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { to: input.to, subject, html, text }
}
