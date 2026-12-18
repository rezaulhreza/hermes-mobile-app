/**
 * How far a view rises for the keyboard. The keyboard comes up from the bottom of the window;
 * a view whose bottom is above the window's bottom is covered only by the part that reaches it.
 *
 * `below` is the room between the view's bottom and the window's bottom. `reserve` is room at the
 * bottom of the view that the keyboard may cover: the gap a composer keeps above the home indicator
 * is not needed above the keyboard. Runs on the UI thread, on every frame of the keyboard.
 */
export function keyboardLift(keyboard: number, below: number, reserve: number): number {
  'worklet'
  return Math.max(0, keyboard - Math.max(0, below) - Math.max(0, reserve))
}

/**
 * The gap under a bar at the bottom of a screen: above the home indicator when the keyboard is
 * away, a small fixed gap above the keyboard when it is up. `reserve` is the part of the resting gap
 * that the keyboard takes over, for `keyboardLift`.
 */
export function bottomGap(homeIndicator: number, gap: number): { resting: number; reserve: number } {
  // The bar sits a little into the home indicator's area: it is a line, not a full row.
  const resting = Math.max(homeIndicator - 10, gap)

  return { resting, reserve: resting - gap }
}
