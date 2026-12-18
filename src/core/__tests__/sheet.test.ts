import { resistDrag, settleSheet, SHEET_TOP_GAP, sheetSize, TOP_SHEET_GAP, TOP_SHEET_MAX } from '../sheet'

describe('sheetSize', () => {
  const window = 800
  const topInset = 50
  const full = window - topInset - SHEET_TOP_GAP

  it('opens a full sheet at the top', () => {
    expect(sheetSize({ detent: 'full', window, topInset })).toEqual({ height: full, stops: [0] })
  })

  it('opens a half sheet at half the window and can rise to full', () => {
    expect(sheetSize({ detent: 'half', window, topInset })).toEqual({ height: full, stops: [full - 400, 0] })
  })

  it('opens a half sheet at full when half is not lower than full', () => {
    expect(sheetSize({ detent: 'half', window: 100, topInset: 50 })).toEqual({ height: 40, stops: [0] })
  })

  it('fits a sheet to its content', () => {
    expect(sheetSize({ detent: 'fit', window, topInset, content: 300 })).toEqual({ height: 300, stops: [0] })
  })

  it('leaves a strip of the screen under a sheet from the top', () => {
    expect(sheetSize({ detent: 'full', window, topInset, edge: 'top' }).height).toBe(window - TOP_SHEET_GAP)
    expect(sheetSize({ detent: 'full', window: 2000, topInset, edge: 'top' }).height).toBe(TOP_SHEET_MAX)
  })

  it('never fits a sheet higher than full', () => {
    expect(sheetSize({ detent: 'fit', window, topInset, content: 2000 }).height).toBe(full)
  })
})

describe('settleSheet', () => {
  const stops = [340, 0]
  const closed = 740

  it('goes back to the nearest stop after a slow drag', () => {
    expect(settleSheet({ stops, closed, at: 300, velocity: 0 })).toBe(340)
    expect(settleSheet({ stops, closed, at: 120, velocity: 0 })).toBe(0)
  })

  it('rises to full on a flick up from half', () => {
    expect(settleSheet({ stops, closed, at: 320, velocity: -1500 })).toBe(0)
  })

  it('closes on a flick down from half', () => {
    expect(settleSheet({ stops, closed, at: 380, velocity: 1600 })).toBe('close')
  })

  it('closes after a slow drag most of the way down', () => {
    expect(settleSheet({ stops, closed, at: 600, velocity: 0 })).toBe('close')
  })

  it('stays open on a small drag of a sheet with one stop', () => {
    expect(settleSheet({ stops: [0], closed: 300, at: 60, velocity: 100 })).toBe(0)
  })
})

describe('resistDrag', () => {
  it('follows the finger towards the edge', () => {
    expect(resistDrag(40)).toBe(40)
  })

  it('moves less and less past the open place', () => {
    expect(resistDrag(-100)).toBe(-40)
    expect(Math.abs(resistDrag(-400))).toBeLessThan(400)
  })
})
