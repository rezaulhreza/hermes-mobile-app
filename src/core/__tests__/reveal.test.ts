import { CODE_PREVIEW_LINES, codePreview, FIRST_BLOCKS, firstShown, nextShown, REVEAL_STEP } from '../reveal'

describe('firstShown', () => {
  it('shows a short answer whole at once', () => {
    expect(firstShown(3)).toBe(3)
    expect(firstShown(FIRST_BLOCKS)).toBe(FIRST_BLOCKS)
  })

  it('shows only the first blocks of a long answer', () => {
    expect(firstShown(54)).toBe(FIRST_BLOCKS)
  })
})

describe('nextShown', () => {
  it('adds a step of blocks', () => {
    expect(nextShown(FIRST_BLOCKS, 54)).toBe(FIRST_BLOCKS + REVEAL_STEP)
  })

  it('stops at the number of blocks', () => {
    expect(nextShown(52, 54)).toBe(54)
    expect(nextShown(54, 54)).toBe(54)
  })
})

describe('codePreview', () => {
  const lines = (count: number) => Array.from({ length: count }, (_, n) => `line ${n}`).join('\n')

  it('keeps short code whole', () => {
    expect(codePreview(lines(10))).toEqual({ text: lines(10), hidden: 0 })
  })

  it('keeps code a little over the limit whole: a button for a few lines is not worth it', () => {
    expect(codePreview(lines(CODE_PREVIEW_LINES + 5)).hidden).toBe(0)
  })

  it('shows the first lines of long code and counts the rest', () => {
    const preview = codePreview(lines(200))

    expect(preview.text).toBe(lines(CODE_PREVIEW_LINES))
    expect(preview.hidden).toBe(200 - CODE_PREVIEW_LINES)
  })
})
