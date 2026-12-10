import { z } from 'zod'

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72

export type PasswordRule =
  | 'minLength'
  | 'maxBytes'
  | 'lower'
  | 'upper'
  | 'digit'
  | 'symbol'

export function passwordChecks(value: string): Record<PasswordRule, boolean> {
  return {
    minLength: [...value].length >= PASSWORD_MIN_LENGTH,
    maxBytes: Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES,
    lower: /[a-z]/.test(value),
    upper: /[A-Z]/.test(value),
    digit: /[0-9]/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  }
}

export function isStrongPassword(value: string): boolean {
  return Object.values(passwordChecks(value)).every(Boolean)
}

export const strongPasswordSchema: z.ZodType<string> = z
  .string()
  .superRefine((value, ctx) => {
    const checks = passwordChecks(value)
    const messages: Record<PasswordRule, string> = {
      minLength: 'Kata sandi minimal 8 karakter.',
      maxBytes: 'Kata sandi maksimal 72 byte.',
      lower: 'Kata sandi harus memuat huruf kecil.',
      upper: 'Kata sandi harus memuat huruf besar.',
      digit: 'Kata sandi harus memuat angka.',
      symbol: 'Kata sandi harus memuat simbol.',
    }
    for (const rule of Object.keys(checks) as PasswordRule[]) {
      if (!checks[rule]) ctx.addIssue({ code: 'custom', message: messages[rule] })
    }
  })
