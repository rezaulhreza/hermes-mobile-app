/**
 * How the drawn face of a bot moves. The numbers are the desktop app's
 * (`facePose` in its `hermes-bots` plugin), so a bot at work looks the same
 * on both: idle sways a little and blinks slowly, work leans and looks
 * about, think leans further. The phone has no 3D body, so the turn of the
 * head is drawn as a narrower body (`squash`).
 *
 * The functions are worklets: the face runs them on the UI thread, once a
 * frame. They stay plain functions, so a test can call them.
 */

export type FaceMood = 'idle' | 'work' | 'think'

export interface FacePose {
  /** Degrees the head leans. */
  tilt: number
  /** Width of the body, 1 for full: the turn of the head. */
  squash: number
  /** Where the eyes look, in units of the 40 by 40 box. */
  gazeX: number
  gazeY: number
  /** The eyes are shut in this frame. */
  blink: number
  /** Opacity of the three dots of a working face. */
  d0: number
  d1: number
  d2: number
}

const RADIANS = Math.PI / 180

/** The face at `t` seconds. */
export function facePose(mood: FaceMood, t: number): FacePose {
  'worklet'

  if (mood === 'think' || mood === 'work') {
    const think = mood === 'think'
    const turn = think ? -18 + Math.sin(t * 0.55) * 14 : -11 + Math.sin(t * 0.48) * 8
    const beat = think ? 2.4 : 2.6

    return {
      tilt: think ? Math.sin(t * 0.48) * 12 + Math.sin(t * 1.35) * 3 : Math.sin(t * 0.42) * 8 + Math.sin(t * 1.1) * 1.6,
      squash: Math.cos(turn * RADIANS),
      gazeX: Math.sin(t * (think ? 0.7 : 0.55)) * 3.6,
      gazeY: think ? -2.2 + Math.sin(t * 0.4) * 2.2 : -1.6 + Math.sin(t * 0.38) * 2,
      blink: t % 1.45 > 1.26 ? 1 : 0,
      d0: 0.2 + 0.8 * Math.max(0, Math.sin(t * beat)),
      d1: 0.2 + 0.8 * Math.max(0, Math.sin(t * beat - 0.7)),
      d2: 0.2 + 0.8 * Math.max(0, Math.sin(t * beat - 1.4))
    }
  }

  return {
    tilt: Math.sin(t * 0.27),
    squash: Math.cos(Math.sin(t * 0.5) * 1.5 * RADIANS),
    gazeX: 0,
    gazeY: 0,
    blink: t % 3.2 > 3.02 ? 1 : 0,
    d0: 0,
    d1: 0,
    d2: 0
  }
}

/** Part of the way from one pose to the next, so a change of mood does not jump. `amount` is 0 to 1. */
export function blendPose(from: FacePose, to: FacePose, amount: number): FacePose {
  'worklet'

  const mix = (a: number, b: number) => a + (b - a) * amount

  return {
    tilt: mix(from.tilt, to.tilt),
    squash: mix(from.squash, to.squash),
    gazeX: mix(from.gazeX, to.gazeX),
    gazeY: mix(from.gazeY, to.gazeY),
    blink: to.blink,
    d0: mix(from.d0, to.d0),
    d1: mix(from.d1, to.d1),
    d2: mix(from.d2, to.d2)
  }
}

/** A face that works shows its dots and opens its eyes wider. */
export const isBusyMood = (mood: FaceMood | undefined): boolean => mood === 'work' || mood === 'think'

/** A start in the cycle for each face, from its colour, so two faces on one screen do not move as one. */
export function faceOffset(seed: string): number {
  let sum = 0

  for (const letter of seed) {
    sum = (sum * 31 + letter.charCodeAt(0)) >>> 0
  }

  return (sum % 1000) / 100
}
