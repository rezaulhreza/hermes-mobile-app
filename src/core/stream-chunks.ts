/**
 * The pieces of a long answer while it streams. Drawing an answer parses its
 * Markdown, and a streaming answer grows many times a second: parsing and
 * drawing all of it each time cost more and more as it grew. Cut into pieces,
 * every piece but the last stays the same text, so its memoised draw is kept
 * and only the last piece is parsed again.
 *
 * A cut falls only on a blank line that is complete (a newline follows it),
 * outside a code fence and outside a block of math, once the piece is at least
 * `STREAM_CHUNK_CHARS` long. Each cut depends only on the text before it, so
 * new text never moves an earlier cut. The pieces join back to the text.
 */

/** About this many characters in a piece before it may end. */
export const STREAM_CHUNK_CHARS = 1200

const FENCE = /^\s*```/

export function streamChunks(text: string, size = STREAM_CHUNK_CHARS): string[] {
  if (text.length < size) {
    return [text]
  }

  const chunks: string[] = []
  let start = 0
  let lineStart = 0
  let inFence = false
  let inMath = false

  for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', lineStart)) {
    const line = text.slice(lineStart, end)
    const next = end + 1

    if (inFence) {
      inFence = !FENCE.test(line)
    } else if (inMath) {
      inMath = !line.trimEnd().endsWith('$$')
    } else if (FENCE.test(line)) {
      inFence = true
    } else if (line.trim().startsWith('$$')) {
      const opening = line.trim().slice(2)

      inMath = !(opening.trimEnd().endsWith('$$') && opening.trim().length > 2)
    } else if (line.trim() === '' && next - start >= size) {
      chunks.push(text.slice(start, next))
      start = next
    }

    lineStart = next
  }

  chunks.push(text.slice(start))

  return chunks
}
