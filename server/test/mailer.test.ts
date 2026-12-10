import { beforeEach, describe, expect, it } from 'vitest'
import { buildPasswordEmail } from '../src/lib/email-templates'
import { clearMailOutbox, getSentMails, resendPayload, sendMail } from '../src/lib/mailer'

describe('pengiriman email', () => {
  beforeEach(() => clearMailOutbox())

  it('mencatat email di outbox saat NODE_ENV=test', async () => {
    await sendMail({
      to: 'a@test.local',
      subject: 'Halo',
      html: '<p>Halo</p>',
      text: 'Halo',
    })
    expect(getSentMails()).toHaveLength(1)
    expect(getSentMails()[0]?.to).toBe('a@test.local')
  })

  it('membuat email undangan dengan tautan dan nama', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'INVITE',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: 'Gudang TSB',
      logoUrl: null,
    })
    expect(mail.subject).toBe('Buat kata sandi akun Gudang TSB')
    expect(mail.text).toContain('Budi')
    expect(mail.text).toContain('https://tsb.test/set-password?token=abc')
  })

  it('membuat email reset dengan subjek yang berbeda', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'RESET',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: 'Gudang TSB',
      logoUrl: null,
    })
    expect(mail.subject).toBe('Atur ulang kata sandi akun Gudang TSB')
    expect(mail.text).toContain('Atur ulang kata sandi')
  })

  it('memakai acuan cid untuk logo yang dilampirkan', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'INVITE',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: 'Gudang TSB',
      logoUrl: 'cid:tsb-logo',
    })
    expect(mail.html).toContain('src="cid:tsb-logo"')
  })

  it('meneruskan lampiran ke badan permintaan Resend', () => {
    const payload = resendPayload({
      to: 'budi@test.local',
      subject: 'Halo',
      html: '<p>Halo</p>',
      text: 'Halo',
      attachments: [
        {
          filename: 'app-logo.png',
          content: 'aGVsbG8=',
          contentType: 'image/png',
          contentId: 'tsb-logo',
        },
      ],
    })
    expect(payload.attachments).toEqual([
      {
        filename: 'app-logo.png',
        content: 'aGVsbG8=',
        content_type: 'image/png',
        content_id: 'tsb-logo',
      },
    ])
  })

  it('tidak mengirim daftar lampiran bila tidak ada', () => {
    const payload = resendPayload({
      to: 'budi@test.local',
      subject: 'Halo',
      html: '<p>Halo</p>',
      text: 'Halo',
    })
    expect(payload).not.toHaveProperty('attachments')
  })

  it('meng-escape nama aplikasi di HTML', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'RESET',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: '<b>Gudang</b>',
      logoUrl: null,
    })
    expect(mail.html).not.toContain('<b>Gudang</b>')
    expect(mail.html).toContain('&lt;b&gt;Gudang&lt;/b&gt;')
  })

  it('meng-escape tautan di atribut href', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'INVITE',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=a&next="x"',
      appName: 'Gudang TSB',
      logoUrl: null,
    })
    expect(mail.html).not.toContain('token=a&next="x"')
    expect(mail.html).toContain('token=a&amp;next=&quot;x&quot;')
  })
})
