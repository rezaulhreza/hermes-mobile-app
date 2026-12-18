/**
 * The motion of a glass sheet: where it stops and where a drag sends it.
 *
 * A sheet is placed by its offset: how far it is moved away from its fully
 * open place, towards the edge it comes from. 0 is fully open. The sheet is
 * gone at `closed` (its own height).
 *
 * `settleSheet` and `resistDrag` run on the UI thread during a drag: they are
 * marked as worklets and must stay free of anything but arithmetic.
 */

/** The heights a sheet can stop at. `fit` takes the height of its content. */
export type SheetDetent = 'full' | 'half' | 'fit'

/** The gap between the top of a full sheet and the safe area, where the screen behind shows. */
export const SHEET_TOP_GAP = 10

/** A sheet from the top leaves this much of the screen under it, and is never taller than `TOP_SHEET_MAX`. */
export const TOP_SHEET_GAP = 72
export const TOP_SHEET_MAX = 820

/** The edge of the screen a sheet comes from. */
export type SheetEdge = 'bottom' | 'top'

/** How far ahead a flick carries the sheet, in seconds of its speed at release. */
const FLICK = 0.18

export interface SheetSize {
  /** The height of the sheet's panel. */
  height: number
  /** The offsets the sheet can rest at, the first one where it opens. */
  stops: number[]
}

/**
 * The panel height and the rest places of a sheet.
 *
 * - `full`: almost the whole window, open at the top.
 * - `half`: the same panel, open at half the window; a drag up takes it to full.
 * - `fit`: the height of the content (`content`), never more than full.
 *
 * A sheet from the top covers the status bar and leaves a strip of the screen
 * under it: its full height is `window - TOP_SHEET_GAP`, at most `TOP_SHEET_MAX`.
 */
export function sheetSize({ detent, window, topInset, content, edge = 'bottom' }: { detent: SheetDetent; window: number; topInset: number; content?: number; edge?: SheetEdge }): SheetSize {
  const full = Math.max(0, edge === 'top' ? Math.min(window - TOP_SHEET_GAP, TOP_SHEET_MAX) : window - topInset - SHEET_TOP_GAP)

  if (detent === 'fit') {
    return { height: Math.min(content ?? full, full), stops: [0] }
  }

  if (detent === 'half') {
    const half = Math.round(window / 2)

    return { height: full, stops: half < full ? [full - half, 0] : [0] }
  }

  return { height: full, stops: [0] }
}

/**
 * Where a released drag sends the sheet: the nearest rest place to where the
 * flick would carry it, or `close` when that is nearer the edge than any stop.
 *
 * `at` is the offset at release; `velocity` is in points a second, positive
 * towards the edge the sheet comes from.
 */
export function settleSheet({ stops, closed, at, velocity }: { stops: readonly number[]; closed: number; at: number; velocity: number }): number | 'close' {
  'worklet'

  const carried = at + velocity * FLICK
  let best: number | 'close' = 'close'
  let distance = Math.abs(closed - carried)

  for (const stop of stops) {
    const gap = Math.abs(stop - carried)

    if (gap < distance) {
      best = stop
      distance = gap
    }
  }

  return best
}

/** A drag past the fully open place moves the sheet less and less, as a pull on something held. */
export function resistDrag(offset: number): number {
  'worklet'

  return offset >= 0 ? offset : -Math.sqrt(-offset) * 4
}
