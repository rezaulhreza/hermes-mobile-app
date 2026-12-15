import { blendPose, faceOffset, facePose, isBusyMood } from '../face'

describe('facePose', () => {
  it('keeps an idle face small and still in the eyes', () => {
    for (const t of [0, 1.3, 7.9, 40]) {
      const pose = facePose('idle', t)

      expect(Math.abs(pose.tilt)).toBeLessThanOrEqual(1)
      expect(pose.squash).toBeGreaterThan(0.99)
      expect(pose.gazeX).toBe(0)
      expect(pose.d0 + pose.d1 + pose.d2).toBe(0)
    }
  })

  it('blinks an idle face near the end of each 3.2 second cycle only', () => {
    expect(facePose('idle', 1).blink).toBe(0)
    expect(facePose('idle', 3.1).blink).toBe(1)
    expect(facePose('idle', 6.3).blink).toBe(1)
  })

  it('leans a thinking face further than a working one', () => {
    const range = (mood: 'work' | 'think') => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(facePose(mood, i / 10).tilt)))

    expect(range('think')).toBeGreaterThan(range('work'))
    expect(range('work')).toBeGreaterThan(5)
  })

  it('turns a busy head, so the body is narrower', () => {
    expect(facePose('work', 0).squash).toBeLessThan(0.99)
    expect(facePose('think', 0).squash).toBeLessThan(facePose('work', 0).squash)
  })

  it('pulses the three dots of a busy face one after the other', () => {
    const pose = facePose('work', 0.6)

    expect(pose.d0).toBeGreaterThan(pose.d1)
    expect(pose.d1).toBeGreaterThan(pose.d2)
    expect(Math.min(pose.d0, pose.d1, pose.d2)).toBeGreaterThanOrEqual(0.2)
  })
})

describe('blendPose', () => {
  it('goes from one pose to the other', () => {
    const from = facePose('idle', 2)
    const to = facePose('think', 2)

    expect(blendPose(from, to, 0).tilt).toBeCloseTo(from.tilt)
    expect(blendPose(from, to, 1).tilt).toBeCloseTo(to.tilt)
    expect(blendPose(from, to, 0.5).gazeY).toBeCloseTo((from.gazeY + to.gazeY) / 2)
  })
})

describe('isBusyMood and faceOffset', () => {
  it('says which moods work', () => {
    expect(isBusyMood('work')).toBe(true)
    expect(isBusyMood('think')).toBe(true)
    expect(isBusyMood('idle')).toBe(false)
    expect(isBusyMood(undefined)).toBe(false)
  })

  it('gives each seed its own start, the same every time', () => {
    expect(faceOffset('hsl(30 68% 58%)')).toBe(faceOffset('hsl(30 68% 58%)'))
    expect(faceOffset('a')).not.toBe(faceOffset('b'))
    expect(faceOffset('anything')).toBeLessThan(10)
  })
})
