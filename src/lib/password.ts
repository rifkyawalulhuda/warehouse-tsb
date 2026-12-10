export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72

export type PasswordRule =
  'minLength' | 'maxBytes' | 'lower' | 'upper' | 'digit' | 'symbol'

export function passwordChecks(value: string): Record<PasswordRule, boolean> {
  return {
    minLength: [...value].length >= PASSWORD_MIN_LENGTH,
    maxBytes: new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    lower: /[a-z]/.test(value),
    upper: /[A-Z]/.test(value),
    digit: /[0-9]/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  }
}

export function isStrongPassword(value: string): boolean {
  return Object.values(passwordChecks(value)).every(Boolean)
}
