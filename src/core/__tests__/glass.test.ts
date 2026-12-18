import { glassMode, seesThroughOnMove, TRANSITION_COVER } from '../glass'

const base = { os: 'ios', nativeGlass: true, blur: true, reduceTransparency: false }

describe('glassMode', () => {
  it('uses the system glass on iOS 26', () => {
    expect(glassMode(base)).toBe('glass')
  })

  it('uses a blur on an older iOS', () => {
    expect(glassMode({ ...base, nativeGlass: false })).toBe('blur')
  })

  it('uses a tint where no blur is in the build', () => {
    expect(glassMode({ ...base, nativeGlass: false, blur: false })).toBe('tint')
  })

  it('uses a tint on Android, even with the blur module', () => {
    expect(glassMode({ ...base, os: 'android', nativeGlass: false })).toBe('tint')
  })

  it('is solid when the user asked for less transparency', () => {
    expect(glassMode({ ...base, reduceTransparency: true })).toBe('solid')
  })
})

describe('TRANSITION_COVER', () => {
  it('is solid before and after a move and thinner in the middle', () => {
    const { inputRange, outputRange } = TRANSITION_COVER

    expect(inputRange).toEqual([0, 0.5, 1])
    expect(outputRange[0]).toBe(1)
    expect(outputRange[2]).toBe(1)
    expect(outputRange[1]).toBeLessThan(1)
    expect(outputRange[1]).toBeGreaterThan(0)
  })
})

describe('seesThroughOnMove', () => {
  it('shows the screen behind with the system glass or a blur', () => {
    expect(seesThroughOnMove('glass', true)).toBe(true)
    expect(seesThroughOnMove('blur', true)).toBe(true)
  })

  it('stays solid without a blur, on a tint, or under "Reduce transparency"', () => {
    expect(seesThroughOnMove('glass', false)).toBe(false)
    expect(seesThroughOnMove('tint', true)).toBe(false)
    expect(seesThroughOnMove('solid', true)).toBe(false)
  })
})
