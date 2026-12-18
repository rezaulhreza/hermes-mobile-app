/**
 * Tool calls that come one after another in a turn fold into one row. A turn
 * that runs a hundred commands shows "Ran 100 commands", not a hundred rows.
 * Any other row (assistant text, thinking, a user message) ends a group.
 */

import type { TranscriptItem } from './transcript'

export type ToolCall = Extract<TranscriptItem, { kind: 'tool' }>

export interface ToolGroup {
  kind: 'tools'
  /** The key of the first call. It stays the same while the group grows, so the list keeps the row. */
  key: string
  calls: ToolCall[]
  /** "Read 12 files, ran 4 commands". */
  summary: string
  /** The call that runs now, for the group row. The newest one when several run. */
  live: ToolCall | null
  failed: number
}

/** A row of the timeline: a row of the transcript, or a group of tool calls. */
export type TimelineRow = Exclude<TranscriptItem, ToolCall> | ToolCall | ToolGroup

/** What a call does, in words that count. `one` is for a single call, `many` gets the number. */
interface Kind {
  one: string
  many: (count: number) => string
}

const verb = (one: string, plural: string): Kind => ({ one, many: count => plural.replace('#', String(count)) })

const COMMAND = verb('ran a command', 'ran # commands')
const READ = verb('read a file', 'read # files')
const EDIT = verb('edited a file', 'edited # files')
const SEARCH = verb('searched the files', 'searched the files # times')
const WEB_SEARCH = verb('searched the web', 'searched the web # times')
const WEB_READ = verb('read a web page', 'read # web pages')
const BROWSER = verb('used the browser', 'took # browser steps')
const COMPUTER = verb('used the computer', 'took # computer steps')
const DELEGATE = verb('started a helper', 'started # helpers')
const PLAN = verb('updated the plan', 'updated the plan # times')
const MEMORY = verb('updated memory', 'updated memory # times')
const SKILL = verb('used a skill', 'used # skills')
const LOOK = verb('looked at an image', 'looked at # images')
const MAKE_IMAGE = verb('made an image', 'made # images')
const TERMINAL_READ = verb('read the terminal', 'read the terminal # times')
const SESSION_SEARCH = verb('searched past chats', 'searched past chats # times')
const OTHER = verb('used a tool', 'used # tools')

const BY_NAME: Record<string, Kind> = {
  terminal: COMMAND,
  execute_code: COMMAND,
  process: COMMAND,
  process_manage: COMMAND,
  close_terminal: COMMAND,
  read_file: READ,
  write_file: EDIT,
  patch: EDIT,
  search_files: SEARCH,
  web_search: WEB_SEARCH,
  web_extract: WEB_READ,
  computer_use: COMPUTER,
  delegate_task: DELEGATE,
  todo: PLAN,
  todo_list: PLAN,
  memory: MEMORY,
  skill_view: SKILL,
  skills_list: SKILL,
  skill_manage: SKILL,
  vision_analyze: LOOK,
  image_generate: MAKE_IMAGE,
  read_terminal: TERMINAL_READ,
  session_search: SESSION_SEARCH
}

function kindOf(name: string): Kind {
  return BY_NAME[name] ?? (name.startsWith('browser_') ? BROWSER : OTHER)
}

/** "Read 12 files, ran 4 commands": each kind once, in the order it first ran. */
export function toolSummary(calls: readonly { name: string }[]): string {
  const counts = new Map<Kind, number>()

  for (const call of calls) {
    const kind = kindOf(call.name)

    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }

  const text = [...counts].map(([kind, count]) => (count === 1 ? kind.one : kind.many(count))).join(', ')

  return text.charAt(0).toUpperCase() + text.slice(1)
}

function group(calls: ToolCall[]): ToolGroup {
  const running = calls.filter(call => call.state === 'running')

  return {
    kind: 'tools',
    key: calls[0].key,
    calls,
    summary: toolSummary(calls),
    live: running[running.length - 1] ?? null,
    failed: calls.filter(call => call.failed).length
  }
}

/** The page of older history a row came from (`o40.` in its key), or '' for the rows the chat opened with. */
function pageOf(key: string): string {
  return /^o\d+\./.exec(key)?.[0] ?? ''
}

/**
 * The rows of the timeline. Two or more calls in a row become one group; a
 * single call stays its own row, as it says more than "Ran a command".
 *
 * Calls of two pages of history never join. A group is keyed by its first
 * call, so a page of older calls that joined the group at the top of the chat
 * gave it a new key: the row mounted again under the user's eyes and flickered.
 */
export function groupToolCalls(items: readonly TranscriptItem[]): TimelineRow[] {
  const rows: TimelineRow[] = []
  let run: ToolCall[] = []

  const close = () => {
    if (run.length === 1) {
      rows.push(run[0])
    } else if (run.length > 1) {
      rows.push(group(run))
    }

    run = []
  }

  for (const item of items) {
    if (item.kind === 'tool') {
      if (run.length && pageOf(run[0].key) !== pageOf(item.key)) {
        close()
      }

      run.push(item)
    } else {
      close()
      rows.push(item)
    }
  }

  close()

  return rows
}

/**
 * The row draws the same as before. A group is made again on each change of
 * the transcript; it is the same row while its calls are the same objects.
 */
export function sameRow(a: TimelineRow, b: TimelineRow): boolean {
  if (a === b) {
    return true
  }

  if (a.kind !== 'tools' || b.kind !== 'tools' || a.key !== b.key || a.calls.length !== b.calls.length) {
    return false
  }

  return a.calls.every((call, index) => call === b.calls[index])
}
