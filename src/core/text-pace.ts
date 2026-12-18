/**
 * How a streaming answer shows its text. The host sends text in bursts: a few
 * words close together, then a stall, then a large piece. The store draws
 * them about sixteen times a second. Painted as they came, the words jumped
 * on in clumps. The screen shows instead a little more of the text on every
 * frame, faster when more waits, so the words flow on at an even pace and the
 * text never falls far behind the host.
 *
 * The text shown is also made safe to draw: half of a mark of Markdown
 * (`**bo`, `` `co ``, `[a link`) drew its raw signs for a moment and then
 * jumped into its style, and a table header drew as a line of pipes until its
 * second line came.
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

const FENCE = /^\s*```/
const MARKER_ONLY = /^\s*([-*+]|\d+[.)]|#{1,6}|>)\s*$/
const TABLE_LINE = /^\s*\|/
const TABLE_RULE = /^\s*\|?\s*:?-{3,}/

/**
 * Streaming text made safe to draw: the last block is closed or held where
 * it stops in the middle of a mark. Text inside an open code fence stays as
 * it is, because a fence draws its text plainly.
 */
export function drawableTail(text: string): string {
  const lines = text.split('\n')

  if (lines.filter(line => FENCE.test(line)).length % 2 === 1) {
    return text
  }

  // A last line that is only the sign of a list item or a heading waits for its first word.
  if (MARKER_ONLY.test(lines[lines.length - 1])) {
    lines.pop()
  }

  // A table draws only once its header has its rule: until then its lines wait. A row still being written waits too.
  let tableFrom = lines.length

  while (tableFrom > 0 && TABLE_LINE.test(lines[tableFrom - 1])) {
    tableFrom -= 1
  }

  if (tableFrom < lines.length) {
    const table = lines.slice(tableFrom)

    if (table.length < 2 || !TABLE_RULE.test(table[1])) {
      lines.length = tableFrom
    } else if (lines.length - tableFrom > 2) {
      lines.pop()
    }
  }

  const head = lines.slice(0, -1)
  const last = closeMarks(lines[lines.length - 1] ?? '')

  return head.length ? `${head.join('\n')}\n${last}` : last
}

/** One line whose end may stop inside a mark: hold a half-typed link, close code and bold, drop a lone sign at the end. */
function closeMarks(line: string): string {
  let shown = line
  // Code first: inside code, every other sign is plain text.
  const ticks = (shown.match(/`/g) ?? []).length

  if (ticks % 2 === 1) {
    return `${shown}\``
  }

  const plain = shown.replace(/`[^`]*`/g, match => ' '.repeat(match.length))
  const open = plain.lastIndexOf('[')

  // A link whose words or address are not complete waits from its bracket.
  const rest = plain.slice(open)

  if (open !== -1 && !/^\[[^\]]*\]\([^)]*\)/.test(rest) && !/^\[[^\]]*\][^(]/.test(rest)) {
    shown = shown.slice(0, open)
  }

  // A sign alone at the end is the start of a mark whose word has not come.
  shown = shown.replace(/(\*{1,2}|_{1,2}|~{1,2})$/, '')

  const bold = (shown.replace(/`[^`]*`/g, '').match(/\*\*/g) ?? []).length

  if (bold % 2 === 1) {
    shown = `${shown.trimEnd()}**`
  }

  const single = (shown.replace(/`[^`]*`/g, '').replace(/\*\*/g, '').replace(/^\s*\*\s/, '').match(/\*/g) ?? []).length

  if (single % 2 === 1) {
    shown = `${shown.trimEnd()}*`
  }

  return shown
}
