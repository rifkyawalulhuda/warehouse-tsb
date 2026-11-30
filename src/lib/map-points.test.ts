import { describe, expect, it } from 'vitest'
import { isPlaced, placePoint } from './map-points'

describe('placePoint', () => {
  it('keeps a point in the middle', () => {
    expect(placePoint(0.5, 0.5)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('keeps a point exactly on the edge', () => {
    expect(placePoint(0, 1)).toEqual({ x: 0, y: 1 })
  })

  it('clamps a point dragged past the edge', () => {
    expect(placePoint(-0.2, 1.4)).toEqual({ x: 0, y: 1 })
  })

  it('clamps a non-finite value to zero', () => {
    expect(placePoint(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({
      x: 0,
      y: 1,
    })
  })
})

describe('isPlaced', () => {
  it('is false when both coordinates are null', () => {
    expect(isPlaced({ mapX: null, mapY: null })).toBe(false)
  })

  it('is false when only one coordinate is set', () => {
    expect(isPlaced({ mapX: 0.5, mapY: null })).toBe(false)
  })

  it('is false when a coordinate is out of range', () => {
    expect(isPlaced({ mapX: 1.5, mapY: 0.5 })).toBe(false)
  })

  it('is true for a point on the edge', () => {
    expect(isPlaced({ mapX: 0, mapY: 1 })).toBe(true)
  })
})
