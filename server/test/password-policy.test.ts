import { describe, expect, it } from 'vitest'
import {
  isStrongPassword,
  passwordChecks,
  strongPasswordSchema,
} from '../src/lib/password'

describe('aturan kata sandi', () => {
  it('menerima kata sandi yang memenuhi semua syarat', () => {
    expect(isStrongPassword('Rahasia123!')).toBe(true)
  })

  it('menolak kata sandi tanpa simbol, angka, atau huruf besar', () => {
    expect(passwordChecks('rahasiaku').symbol).toBe(false)
    expect(passwordChecks('Rahasia123').symbol).toBe(false)
    expect(passwordChecks('rahasia123!').upper).toBe(false)
    expect(passwordChecks('Rahasia!!!').digit).toBe(false)
  })

  it('menolak yang terlalu pendek dan menghitung panjang sebagai karakter', () => {
    expect(passwordChecks('Aa1!').minLength).toBe(false)
  })

  it('menolak lebih dari 72 byte walau karakternya sedikit', () => {
    const emoji = '😀'.repeat(19) + 'Aa1!' // 80 byte, 23 karakter
    expect(passwordChecks(emoji).minLength).toBe(true)
    expect(passwordChecks(emoji).maxBytes).toBe(false)
    expect(isStrongPassword(emoji)).toBe(false)
  })

  it('menerima tepat 72 byte', () => {
    const value = 'A'.repeat(68) + 'a1!?' // 72 byte
    expect(isStrongPassword(value)).toBe(true)
  })

  it('skema Zod menolak kata sandi lemah dengan pesan yang spesifik', () => {
    const result = strongPasswordSchema.safeParse('rahasiaku')
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual(
      expect.arrayContaining(['Kata sandi harus memuat huruf besar.'])
    )
  })
})
