/**
 * Dictation into a message field: the words go into the field while the user
 * talks, after what the user typed before the tap. These are the rules with
 * no audio in them.
 */

/** The field: what the user typed before the dictation, then the words said so far. */
export function withDictation(typed: string, words: string): string {
  const said = words.trim()

  if (!said) {
    return typed
  }

  const before = typed.trimEnd()

  if (!before) {
    return said
  }

  // A typed line that ends with a line break keeps it: the words start the next line.
  return /\n\s*$/.test(typed) ? `${before}\n${said}` : `${before} ${said}`
}

const PREFIX = /^dictation stopped:\s*/i
/** One line beside the microphone: a long fault is cut at a word. */
const LINE_MAX = 90

/** Why a dictation stopped, as one short line: "Dictation stopped: <reason>." */
export function dictationFaultLine(reason: string): string {
  const text = reason.replace(PREFIX, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '')

  if (!text) {
    return 'Dictation stopped.'
  }

  const cut = text.length > LINE_MAX ? `${text.slice(0, text.lastIndexOf(' ', LINE_MAX) > 0 ? text.lastIndexOf(' ', LINE_MAX) : LINE_MAX)}…` : `${text}.`

  return `Dictation stopped: ${cut}`
}

/** The words heard so far: the final parts, then the live part, as one line. */
export function heardWords(heard: { said: string; partial: string }): string {
  return [heard.said.trim(), heard.partial.trim()].filter(Boolean).join(' ')
}

/**
 * The field of a dictation in two parts: `fixed` (what was typed and the final words) and
 * `live` (the words that can still change). `fixed + live` is the whole field.
 */
export function dictationParts(typed: string, heard: { said: string; partial: string }): { fixed: string; live: string } {
  const whole = withDictation(typed, heardWords(heard))
  const fixed = withDictation(typed, heard.said)

  return whole.startsWith(fixed) ? { fixed, live: whole.slice(fixed.length) } : { fixed: whole, live: '' }
}

/** Below this the microphone is quiet: the waveform shows a dot, not a bar. */
const QUIET_LEVEL = 0.03
/** A voice near the phone is about this loud; louder is a full bar. */
const LOUD_LEVEL = 0.35

/** The newest level at the end, the oldest dropped: the waveform moves from right to left. */
export function pushLevel(levels: readonly number[], level: number, size: number): number[] {
  return [...levels, Math.max(0, level)].slice(-size)
}

/** The height of one waveform bar, 0 to 1. 0: quiet, draw a dot. */
export function barHeight(level: number): number {
  if (level < QUIET_LEVEL) {
    return 0
  }

  // A square root lifts a soft voice, so a quiet speaker still sees the bars move.
  return Math.min(1, Math.max(0.15, Math.sqrt((level - QUIET_LEVEL) / (LOUD_LEVEL - QUIET_LEVEL))))
}
