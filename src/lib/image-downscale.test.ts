import { describe, expect, it } from 'vitest'
import { fitWithin } from './image-downscale'

describe('fitWithin', () => {
  it('leaves a small image alone', () => {
    expect(fitWithin(1200, 800, 2400)).toEqual({ width: 1200, height: 800 })
  })

  it('scales the longest edge down to the cap and keeps the ratio', () => {
    expect(fitWithin(6000, 4000, 2400)).toEqual({ width: 2400, height: 1600 })
  })

  it('scales a portrait image by its height', () => {
    expect(fitWithin(3000, 6000, 2400)).toEqual({ width: 1200, height: 2400 })
  })
})
