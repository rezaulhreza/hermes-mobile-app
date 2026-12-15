/**
 * A message the user sends while the bot works. The host stores it as a
 * standalone user row inside a marker for the model. A screen shows the
 * words of the user only, without the marker.
 */

const MARKER_LEAD = '[OUT-OF-BAND USER MESSAGE'
const MARKER_OPEN = /^\[OUT-OF-BAND USER MESSAGE[^\]\n]*\]\r?\n?/
const MARKER_CLOSE = /\[\/OUT-OF-BAND USER MESSAGE\]/

/**
 * The user's words from a stored mid-turn message, without the model-facing
 * marker. Text without a complete marker comes back unchanged.
 */
export function withoutSteerMarker(text: string): string {
  const lead = text.trimStart()

  if (!lead.startsWith(MARKER_LEAD)) {
    return text
  }

  const open = MARKER_OPEN.exec(lead)

  if (!open) {
    return text
  }

  const rest = lead.slice(open[0].length)
  const close = rest.search(MARKER_CLOSE)

  return close === -1 ? text : rest.slice(0, close).trim()
}
