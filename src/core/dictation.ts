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
