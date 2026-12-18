/**
 * How a glass surface is drawn on this phone. The order of choice:
 *
 * 1. `solid`: the user asked for less transparency. A plain surface, no see-through.
 * 2. `glass`: the system Liquid Glass of iOS 26.
 * 3. `blur`: a blur of what is behind, under a tint (iOS before 26).
 * 4. `tint`: a tint only, where no blur exists (Android, or a build without the blur module).
 */
export type GlassMode = 'solid' | 'glass' | 'blur' | 'tint'

export interface GlassSupport {
  os: string
  /** The Liquid Glass API exists on this phone. */
  nativeGlass: boolean
  /** The blur view is in this build. */
  blur: boolean
  reduceTransparency: boolean
}

export function glassMode({ os, nativeGlass, blur, reduceTransparency }: GlassSupport): GlassMode {
  if (reduceTransparency) {
    return 'solid'
  }

  if (os === 'ios' && nativeGlass) {
    return 'glass'
  }

  // The blur of Android is slow and not like iOS: a tint looks better and costs nothing.
  if (os === 'ios' && blur) {
    return 'blur'
  }

  return 'tint'
}

/**
 * A screen of the stack shows the screen under it, blurred, while it slides in
 * or out. Its own background covers that blur at rest and thins only in the
 * middle of the move, so the end of a move has no jump.
 *
 * The cover's opacity follows the screen's transition progress (0 to 1, for
 * the screen that comes and the one that goes): solid at both ends, thinnest at
 * the middle.
 */
export const TRANSITION_COVER = { inputRange: [0, 0.5, 1], outputRange: [1, 0.42, 1] }

/** The screen behind can show through only where a blur exists: never under "Reduce transparency" or on a tint. */
export function seesThroughOnMove(mode: GlassMode, blur: boolean): boolean {
  return blur && (mode === 'glass' || mode === 'blur')
}
