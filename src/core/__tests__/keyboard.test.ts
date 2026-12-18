import { bottomGap, keyboardLift } from '@/core/keyboard'

describe('keyboardLift', () => {
  it('rises by the whole keyboard for a view at the bottom of the window', () => {
    expect(keyboardLift(336, 0, 0)).toBe(336)
  })

  it('rises only by the part of the keyboard that reaches the view', () => {
    expect(keyboardLift(336, 100, 0)).toBe(236)
  })

  it('does not move a view that the keyboard does not reach', () => {
    expect(keyboardLift(336, 400, 0)).toBe(0)
    expect(keyboardLift(0, 0, 24)).toBe(0)
  })

  it('lets the keyboard cover the reserve at the bottom of the view', () => {
    expect(keyboardLift(336, 0, 12)).toBe(324)
  })

  it('follows the keyboard on every frame with no step', () => {
    const lifts = [0, 6, 12, 13, 50, 336].map(height => keyboardLift(height, 0, 12))

    expect(lifts).toEqual([0, 0, 0, 1, 38, 324])
  })

  it('reads a negative room as none', () => {
    expect(keyboardLift(300, -20, -5)).toBe(300)
  })
})

describe('bottomGap', () => {
  it('rests a little into the home indicator and gives that room to the keyboard', () => {
    expect(bottomGap(34, 12)).toEqual({ resting: 24, reserve: 12 })
  })

  it('keeps the small gap on a phone with no home indicator', () => {
    expect(bottomGap(0, 12)).toEqual({ resting: 12, reserve: 0 })
  })
})
