import { describe, expect, it } from 'vitest'
import {
  clampPinScale,
  pinFontSize,
  PIN_SCALE_MAX,
  PIN_SCALE_MIN,
} from './map-pin'

/**
 * Ukuran pin dock.
 *
 * Yang diuji bukan angka ajaibnya, melainkan dua sifat yang membuat pin tetap
 * berguna: ia ikut mengecil bersama denah (satuan `cqw`, bukan piksel tetap),
 * dan batas atasnya mencegah satu pin menelan zona di sekitarnya.
 */
describe('clampPinScale', () => {
  it('keeps a scale inside the range', () => {
    expect(clampPinScale(150)).toBe(150)
  })

  it('pulls values below the minimum up to the minimum', () => {
    expect(clampPinScale(10)).toBe(PIN_SCALE_MIN)
  })

  it('pulls values above the maximum down to the maximum', () => {
    expect(clampPinScale(900)).toBe(PIN_SCALE_MAX)
  })

  it('falls back to 100 for anything that is not a number', () => {
    expect(clampPinScale(null)).toBe(100)
    expect(clampPinScale(undefined)).toBe(100)
    expect(clampPinScale(Number.NaN)).toBe(100)
  })
})

describe('pinFontSize', () => {
  it('uses container units so the pin shrinks with the map', () => {
    expect(pinFontSize(100)).toContain('cqw')
  })

  it('scales the container-relative part with the setting', () => {
    expect(pinFontSize(100)).toContain('1.8cqw')
    expect(pinFontSize(200)).toContain('3.6cqw')
    expect(pinFontSize(50)).toContain('0.9cqw')
  })

  it('keeps a readable floor and a ceiling so the pin cannot swallow the map', () => {
    expect(pinFontSize(100)).toBe('clamp(9px, 1.8cqw, 18px)')
    expect(pinFontSize(250)).toBe('clamp(9px, 4.5cqw, 45px)')
  })

  it('clamps an out-of-range value instead of emitting it', () => {
    expect(pinFontSize(5000)).toBe(pinFontSize(PIN_SCALE_MAX))
    expect(pinFontSize(1)).toBe(pinFontSize(PIN_SCALE_MIN))
  })
})
