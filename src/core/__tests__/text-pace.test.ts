import { PACE_FINISH_MS, PACE_SPREAD_MS, paceStep, revealedText } from '../text-pace'

const FRAME = 1000 / 60

/** Frames until all of `total` shows, from `shown`. */
function framesToShow(shown: number, total: number, streaming: boolean): number {
  let frames = 0

  for (let now = shown; now < total; frames += 1) {
    now = paceStep(now, total, FRAME, streaming)
  }

  return frames
}

describe('paceStep', () => {
  it('shows nothing more when all shows', () => {
    expect(paceStep(10, 10, FRAME, true)).toBe(10)
    expect(paceStep(12, 10, FRAME, true)).toBe(10)
  })

  it('shows at least one more character a frame, and never more than the text', () => {
    expect(paceStep(0, 1, FRAME, true)).toBe(1)
    expect(paceStep(0, 3, 10_000, false)).toBe(3)
    expect(paceStep(5, 6, 0, true)).toBe(6)
  })

  it('goes faster when more text waits', () => {
    const small = paceStep(0, 40, FRAME, true)
    const large = paceStep(0, 400, FRAME, true)

    expect(large).toBeGreaterThan(small * 5)
  })

  it('shows a burst over a few hundred milliseconds, not in one frame', () => {
    const frames = framesToShow(0, 300, true)

    expect(frames).toBeGreaterThan(8)
    expect(frames * FRAME).toBeLessThan(PACE_SPREAD_MS * 5)
  })

  it('finishes faster once the answer ended', () => {
    expect(framesToShow(0, 300, false)).toBeLessThan(framesToShow(0, 300, true))
    expect(framesToShow(0, 300, false) * FRAME).toBeLessThan(PACE_FINISH_MS * 6)
  })

  it('does not leap after a long frame', () => {
    expect(paceStep(0, 1000, 2000, true)).toBe(paceStep(0, 1000, 64, true))
  })

  it('keeps an even pace while text streams in steadily', () => {
    // 300 characters a second, in packets every 60 ms.
    let total = 0
    let shown = 0
    const steps: number[] = []

    for (let frame = 0; frame < 240; frame += 1) {
      if (frame % 4 === 0) {
        total += 18
      }

      const next = paceStep(shown, total, FRAME, true)

      steps.push(next - shown)
      shown = next
    }

    const late = steps.slice(60)

    // Every frame after the start shows some text, and no frame shows a clump.
    expect(late.every(step => step >= 1)).toBe(true)
    expect(Math.max(...late)).toBeLessThanOrEqual(10)
    expect(total - shown).toBeLessThan(150)
  })
})

describe('revealedText', () => {
  it('cuts the text to the count', () => {
    expect(revealedText('Hello', 3)).toBe('Hel')
    expect(revealedText('Hello', 9)).toBe('Hello')
    expect(revealedText('Hello', -1)).toBe('')
  })

  it('never cuts an emoji in two', () => {
    expect(revealedText('a😀b', 2)).toBe('a😀')
  })
})
