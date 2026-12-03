/**
 * Validasi form Papan Informasi yang bisa dijelaskan sebelum menyentuh
 * jaringan. Aturan sebenarnya tetap di server (`server/src/modules/info/
 * validate.ts`); fungsi ini hanya menangkap kesalahan yang menyebalkan untuk
 * ditunggu lewat balasan 400.
 */
import type { MessageKey, Vars } from '@/lib/i18n/translate'
import { INFO_LIMITS, localInputToIso, type InfoForm } from './shared'

export type InfoValidationProblem = {
  messageKey: MessageKey
  vars?: Vars
}

export function validateInfoForm(form: InfoForm): InfoValidationProblem | null {
  const title = form.title.trim()
  const body = form.body.trim()

  if (!title || title.length > INFO_LIMITS.title) {
    return { messageKey: 'infoBoard.validation.title' }
  }
  if (form.body.length > INFO_LIMITS.body) {
    return { messageKey: 'infoBoard.validation.body' }
  }
  if (form.kind !== 'GUIDE' && !body) {
    return { messageKey: 'infoBoard.validation.body' }
  }

  const published = localInputToIso(form.publishedAt)
  const expires = localInputToIso(form.expiresAt)
  if (published && expires && new Date(expires) <= new Date(published)) {
    return { messageKey: 'infoBoard.validation.expires' }
  }

  if (form.kind !== 'GUIDE') return null
  if (!body && form.steps.length === 0) {
    return { messageKey: 'infoBoard.validation.guideContent' }
  }
  for (const [index, step] of form.steps.entries()) {
    const video = step.videoUrl.trim()
    if (video && !video.startsWith('https://')) {
      return {
        messageKey: 'infoBoard.validation.video',
        vars: { number: index + 1 },
      }
    }
  }
  return null
}
