import { glassMode } from '../glass'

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
