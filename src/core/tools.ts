/**
 * What a tool row can show when the user opens it: what the agent asked the
 * tool to do, what came back, and the change to a file when there was one.
 */

export interface ToolDetail {
  /** The arguments, one per line, as the agent wrote them. */
  input?: string
  output?: string
  /** A unified diff of the file the tool changed. */
  diff?: string
  /** The host path of the picture the tool took (a capture of the screen). */
  picture?: string
}

// A tool can print megabytes. The sheet is for reading; the agent has the full text.
const OUTPUT_LIMIT = 20_000

function clip(text: string): string {
  return text.length > OUTPUT_LIMIT ? `${text.slice(0, OUTPUT_LIMIT)}\n… (${text.length - OUTPUT_LIMIT} more characters)` : text
}

// JSON for "nothing". The gateway sends `{}` as the text of a call with no arguments.
const NOTHING = new Set(['', '{}', '[]', 'null', '""'])

function isNothing(text: string): boolean {
  return NOTHING.has(text.trim())
}

function asText(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }

  if (value === null || value === undefined) {
    return ''
  }

  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/**
 * The arguments as text. One short value per line reads better on a phone
 * than JSON; a long or nested value keeps its JSON shape under its name.
 */
export function toolInput(args: Record<string, unknown> | null | undefined, fallback?: string | null): string | undefined {
  const entries = Object.entries(args ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== '')

  if (!entries.length) {
    return fallback && !isNothing(fallback) ? fallback.trim() : undefined
  }

  // A tool with one argument (a command, a path) needs no name in front of it.
  if (entries.length === 1 && typeof entries[0][1] === 'string') {
    return clip(entries[0][1])
  }

  return clip(
    entries
      .map(([name, value]) => {
        const text = asText(value)

        return text.includes('\n') ? `${name}:\n${text}` : `${name}: ${text}`
      })
      .join('\n')
  )
}

export function toolOutput(resultText: string | null | undefined, result?: unknown): string | undefined {
  const text = (resultText ?? '').trim() || asText(result).trim()

  return isNothing(text) ? undefined : clip(text)
}

/**
 * The output of a tool as the backend stores it. Most tools store a JSON
 * object with `output`, and an `exit_code` or `error` when something failed.
 * The user wants the output, and the failure only when there is one.
 */
export function storedToolOutput(content: unknown): string | undefined {
  return storedToolResult(content).output
}

/**
 * The output and whether the call failed, from one read of the stored text.
 * A long chat has many large outputs, and each read of one costs time on open.
 */
export function storedToolResult(content: unknown): { output: string | undefined; failed: boolean } {
  let value = content

  if (typeof content === 'string') {
    try {
      value = JSON.parse(content)
    } catch {
      return { output: toolOutput(content), failed: false }
    }
  }

  const failed = failedResult(value)

  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof (value as { output?: unknown }).output !== 'string') {
    return { output: toolOutput(null, value), failed }
  }

  const { output, exit_code: exitCode, error } = value as { output: string; exit_code?: unknown; error?: unknown }
  // Not a regular expression: on the phone's engine, /\s+$/ over a long output took longer than reading its JSON.
  const lines = [output.trimEnd()]

  if (typeof exitCode === 'number' && exitCode !== 0) {
    lines.push(`exit code ${exitCode}`)
  }

  if (typeof error === 'string' && error.trim()) {
    lines.push(error.trim())
  }

  return { output: toolOutput(lines.filter(Boolean).join('\n')), failed }
}

// The path can hold spaces. It ends at the quote of its JSON value, or at white space in a sentence.
const PICTURE_IN_JSON = /"screenshot_path"\s*:\s*"((?:[^"\\]|\\.)+)"/
const PICTURE_IN_WORDS = /screenshot saved to\s+(\S+\.(?:png|jpe?g|webp))/i

/**
 * The picture a tool took, as a path on the host. A capture of the screen
 * names it in `screenshot_path` of its result; a stored result is JSON text
 * with the same field, and the short summary says "saved to <path>".
 */
export function toolPicture(result: unknown, text?: string | null): string | undefined {
  const direct = (result as { screenshot_path?: unknown } | null | undefined)?.screenshot_path

  if (typeof direct === 'string' && direct.trim()) {
    return direct.trim()
  }

  const inJson = PICTURE_IN_JSON.exec(text ?? '')

  if (inJson) {
    try {
      return JSON.parse(`"${inJson[1]}"`) as string
    } catch {
      return inJson[1]
    }
  }

  return PICTURE_IN_WORDS.exec(text ?? '')?.[1]
}

/** Only the fields that have something, so a row with no detail has no empty object to compare. */
export function toolDetail(detail: ToolDetail): ToolDetail {
  return Object.fromEntries(Object.entries(detail).filter(([, value]) => typeof value === 'string' && value.trim())) as ToolDetail
}

export function hasToolDetail(detail: ToolDetail): boolean {
  return Boolean(detail.input || detail.output || detail.diff || detail.picture)
}

export type DiffLineKind = 'add' | 'remove' | 'hunk' | 'file' | 'context'

/** The lines of a unified diff with what each one is, for colour. */
export function diffLines(diff: string): { kind: DiffLineKind; text: string }[] {
  return diff
    .replace(/\s+$/, '')
    .split('\n')
    .map(text => ({
      kind: /^(\+\+\+|---|diff |index )/.test(text)
        ? 'file'
        : text.startsWith('@@')
          ? 'hunk'
          : text.startsWith('+')
            ? 'add'
            : text.startsWith('-')
              ? 'remove'
              : 'context',
      text
    }))
}

/**
 * The keys of the assistant rows that end a turn: the answer the user reads,
 * not the short lines between tool calls. Copy and share sit under these.
 */
export function finalAnswerKeys(items: readonly { kind: string; key: string; streaming?: boolean }[], running: boolean): Set<string> {
  const found: string[] = []
  // The kind of the next row that counts, read from the end: notices and command output do not end a turn.
  let next: string | null = null

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]

    // The last row of a turn in flight can still grow into more work.
    if (item.kind === 'assistant' && !item.streaming && (next ? next === 'user' || next === 'arrival' : !running)) {
      found.push(item.key)
    }

    if (item.kind !== 'notice' && item.kind !== 'output') {
      next = item.kind
    }
  }

  return new Set(found.reverse())
}

/** "42% · Indexing files", "3 of 10", or the message alone: how far a long call of a tool is. Empty when the host said nothing usable. */
export function progressWords(payload: { progress?: unknown; total?: unknown; percent?: unknown; message?: unknown } | null | undefined): string {
  const message = typeof payload?.message === 'string' ? payload.message.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
  const percent = typeof payload?.percent === 'number' && Number.isFinite(payload.percent) ? Math.max(0, Math.min(100, Math.round(payload.percent))) : null
  const progress = typeof payload?.progress === 'number' && Number.isFinite(payload.progress) ? payload.progress : null
  const total = typeof payload?.total === 'number' && payload.total > 0 ? payload.total : null
  const amount = percent !== null ? `${percent}%` : progress !== null && total !== null ? `${progress} of ${total}` : ''

  return [amount, message].filter(Boolean).join(' · ')
}

/**
 * The call failed, as its result says: an exit code that is not 0, an error
 * text, or `success: false`. A result that is plain text says nothing, so it
 * is not a failure.
 */
export function toolFailed(result: unknown): boolean {
  if (typeof result !== 'string') {
    return failedResult(result)
  }

  try {
    return failedResult(JSON.parse(result))
  } catch {
    return false
  }
}

function failedResult(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const { exit_code: exitCode, error, success } = value as { exit_code?: unknown; error?: unknown; success?: unknown }

  return (typeof exitCode === 'number' && exitCode !== 0) || (typeof error === 'string' && error.trim() !== '') || success === false
}
