/**
 * A long answer drawn at once can take a frame of 200 ms or more: its
 * paragraphs and a long code block are many text views. In a chat that is
 * often an older answer the list mounts as the window moves, so the user sees
 * a stall that has nothing to do with what is on screen. These rules give a
 * long answer a cheap first draw: the first blocks at once, the rest a few at
 * a time on the frames after, and a long code block cut to its first lines
 * with a way to show the rest.
 */

/** The blocks of an answer drawn at once. */
export const FIRST_BLOCKS = 6
/** The blocks added on each frame after the first draw. */
export const REVEAL_STEP = 6
/** The lines of a code block drawn before "Show all". */
export const CODE_PREVIEW_LINES = 30
/** Code this many lines over the preview is drawn whole: a button for a few lines is not worth it. */
const CODE_SLACK = 10

export function firstShown(total: number): number {
  return Math.min(total, FIRST_BLOCKS)
}

export function nextShown(shown: number, total: number): number {
  return Math.min(total, shown + REVEAL_STEP)
}

export function codePreview(text: string): { text: string; hidden: number } {
  const lines = text.split('\n')

  if (lines.length <= CODE_PREVIEW_LINES + CODE_SLACK) {
    return { text, hidden: 0 }
  }

  return { text: lines.slice(0, CODE_PREVIEW_LINES).join('\n'), hidden: lines.length - CODE_PREVIEW_LINES }
}
