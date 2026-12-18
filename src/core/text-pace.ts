/**
 * How a streaming answer shows its text. The host sends text in bursts: a few
 * words close together, then a stall, then a large piece. The store draws
 * them about sixteen times a second. Painted as they came, the words jumped
 * on in clumps. The screen shows instead a little more of the text on every
 * frame, faster when more waits, so the words flow on at an even pace and the
 * text never falls far behind the host.

 */

/** While the answer streams, the text that waits is shown over about this time. */
export const PACE_SPREAD_MS = 300
/** After the answer ended, the rest is shown over about this time. */
export const PACE_FINISH_MS = 140
/** The slowest pace, in characters a second: the last few characters never crawl. */
export const PACE_MIN_CPS = 60
/** A frame longer than this counts as this long: after a stall the text does not leap. */
export const PACE_MAX_FRAME_MS = 64
/**
 * A streaming answer that is longer than this when it first draws shows at
 * once: the chat opened again while the answer streamed, and typing out what
 * the user saw before would only hold them up.
 */
export const PACE_FRESH_CHARS = 400

/**
 * The count of characters to show after a frame of `elapsedMs`, from `shown`
 * of `total`. Always at least one more while some wait, never more than all.
 */
export function paceStep(shown: number, total: number, elapsedMs: number, streaming: boolean): number {
  if (shown >= total) {
    return total
  }

  const frame = Math.min(Math.max(elapsedMs, 0), PACE_MAX_FRAME_MS)
  const perMs = Math.max(PACE_MIN_CPS / 1000, (total - shown) / (streaming ? PACE_SPREAD_MS : PACE_FINISH_MS))

  return Math.min(total, shown + Math.max(1, Math.round(perMs * frame)))
}

/** The first `count` characters, never half of a character that takes two code units (an emoji). */
export function revealedText(text: string, count: number): string {
  let end = Math.max(0, Math.min(count, text.length))
  const code = text.charCodeAt(end - 1)

  if (end < text.length && code >= 0xd800 && code <= 0xdbff) {
    end += 1
  }

  return text.slice(0, end)
}
