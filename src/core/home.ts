/**
 * The Chats home: the conversations grouped by the bot they belong to. Each
 * bot is one header (its face, its name, what it does now, how many chats it
 * has unread) that folds its chats open and shut. This file has the rules
 * with no screen in them.
 */

import { type Bot, BOT_CHAT_TITLE, botMark, type ReadMarks } from './bots'
import type { FaceMood } from './face'
import { relativeTime } from './format'
import { type LiveState, rowProfile, type SessionRow, sessionTitle, type SessionWork } from './sessions'

/** What a bot does now, as its header says it. */
export type BotState = 'waiting' | 'replying' | 'working'

export const BOT_STATE_LABEL: Record<BotState, string> = {
  waiting: 'Needs you',
  replying: 'Replying',
  working: 'Working'
}

export interface BotThread {
  /** The name of the profile: the id of the group. */
  key: string
  /** The bot, or undefined for a profile the list of bots does not know yet. */
  bot?: Bot
  title: string
  state?: BotState
  /** How its face moves: it replies (think), it works (work), or neither. */
  mood: FaceMood
  /** Chats with words the user did not read, its own long chat too. */
  unread: number
  /** Its chats: the ones that work or wait first, then pinned, then the newest. Its own long chat is first of the rest. */
  chats: SessionRow[]
  /** How many chats the host says the bot has. Absent when the count can differ from the rows on the phone. */
  total?: number
  /** Unix seconds of its newest activity. */
  lastActive: number
}

export interface ThreadInput {
  rows: readonly SessionRow[]
  bots: readonly Bot[]
  live: Readonly<Record<string, LiveState>>
  work: Readonly<Record<string, SessionWork>>
  read: ReadMarks
  /**
   * A search, a channel, a project or the archive narrows the list: a bot
   * shows only with a chat that matches, and its own long chat (which is in
   * none of those) stays out.
   */
  narrowed: boolean
  /** Show this bot only (the profile filter). */
  only?: string | null
  /** The number of conversations each profile has on the host. Only used for an unfiltered list, where the rows on the phone are one page. */
  totals?: Readonly<Record<string, number>> | null
}

const at = (row: SessionRow) => row.last_active ?? row.started_at ?? 0

/** The long chat of a bot, as a row of the list. The host leaves it out of its own list of conversations. */
function botChatRow(bot: Bot, unread: boolean): SessionRow {
  return {
    id: bot.chatId as string,
    title: BOT_CHAT_TITLE,
    preview: bot.preview,
    last_active: bot.lastActive || null,
    profile: bot.isDefault ? null : bot.name,
    is_default_profile: bot.isDefault,
    unread
  }
}

function order(rows: SessionRow[], live: Readonly<Record<string, LiveState>>, first?: string): SessionRow[] {
  const rank = (row: SessionRow) => (live[row.id] ? 0 : row.pinned ? 1 : row.id === first ? 2 : 3)

  return rows.sort((a, b) => rank(a) - rank(b) || at(b) - at(a))
}

/** The bots of the home, each with its chats, in the order the home shows them: pinned bots first, put-away bots last, the rest by their newest activity. */
export function botThreads({ rows, bots, live, work, read, narrowed, only, totals }: ThreadInput): BotThread[] {
  const main = bots.find(bot => bot.isDefault)?.name ?? 'default'
  const byKey = new Map<string, SessionRow[]>()

  for (const row of rows) {
    const key = rowProfile(row) ?? main

    byKey.set(key, [...(byKey.get(key) ?? []), row])
  }

  const known = new Set(bots.map(bot => bot.name))
  const keys = [...bots.map(bot => bot.name), ...[...byKey.keys()].filter(key => !known.has(key))]

  const threads = keys.flatMap((key): BotThread[] => {
    if (only && key !== only) {
      return []
    }

    const bot = bots.find(known => known.name === key)
    const chats = [...(byKey.get(key) ?? [])]
    const mark = bot ? botMark(bot, live, read) : { live: undefined, unread: false }
    // The long chat of the bot is in the list of the host only now and then. It shows once.
    const own = bot?.chatId && !narrowed && !chats.some(row => row.id === bot.chatId || row.id === bot.chatRoot) ? botChatRow(bot, mark.unread) : null

    if (own) {
      chats.push(own)
    }

    if (narrowed && !chats.length) {
      return []
    }

    const states = chats.map(row => live[row.id])
    const busy = chats.some(row => work[row.id]) || Boolean(bot?.working)
    const state: BotState | undefined =
      states.includes('waiting') || mark.live === 'waiting' ? 'waiting' : states.includes('working') ? 'replying' : busy || mark.live === 'working' ? 'working' : undefined

    return [
      {
        key,
        bot,
        title: bot?.title ?? key.charAt(0).toUpperCase() + key.slice(1),
        state,
        mood: state === 'replying' ? 'think' : state === 'working' ? 'work' : 'idle',
        unread: chats.filter(row => row.unread).length,
        chats: order(chats, live, own?.id),
        ...(!narrowed && totals && totals[key] !== undefined ? { total: totals[key] } : {}),
        lastActive: Math.max(bot?.lastActive ?? 0, ...chats.map(at))
      }
    ]
  })

  const rank = (thread: BotThread) => (thread.bot?.pinned ? 0 : thread.bot?.hidden ? 2 : 1)

  return threads.sort((a, b) => rank(a) - rank(b) || b.lastActive - a.lastActive || a.title.localeCompare(b.title))
}

/**
 * The line under the name of a bot. Open: how many chats it has. Shut: its
 * newest chat and when, so the user sees what is new without opening it.
 */
export function threadLine(thread: BotThread, open: boolean, now = Date.now()): string {
  const count = thread.total ?? thread.chats.length

  if (!count) {
    return 'No chats yet'
  }

  if (open || !thread.chats.length) {
    return count === 1 ? '1 chat' : `${count} chats`
  }

  const newest = thread.chats.reduce((best, row) => (at(row) > at(best) ? row : best))
  const title = newest.title?.trim() === BOT_CHAT_TITLE ? `Chat with ${thread.title}` : sessionTitle(newest)
  const when = at(newest) ? relativeTime(at(newest), now) : ''

  return when ? `${title} · ${when}` : title
}

/**
 * The bots that are open. With nothing saved for this workspace, the first
 * bot is open. A search opens every bot, so each match shows.
 */
export function openThreads(saved: readonly string[] | undefined, threads: readonly BotThread[], searching: boolean): Set<string> {
  if (searching) {
    return new Set(threads.map(thread => thread.key))
  }

  return new Set(saved ?? threads.slice(0, 1).map(thread => thread.key))
}

/** The bots to save as open after a tap on one header. */
export function toggledThreads(open: ReadonlySet<string>, key: string): string[] {
  return open.has(key) ? [...open].filter(other => other !== key) : [...open, key]
}

/** How many chats of an open bot show before "Show more", and how many more each tap shows. */
export const THREAD_FIRST = 3
export const THREAD_STEP = 10

/** The chats an open bot shows: the first `shown`, and every later one that works, waits or is unread. */
export function shownChats(thread: BotThread, shown: number, live: Readonly<Record<string, LiveState>>): SessionRow[] {
  return thread.chats.filter((row, index) => index < shown || live[row.id] || row.unread)
}

/** "Show 3 more", or null when every chat shows. */
export function moreWords(thread: BotThread, showing: number): string | null {
  const left = thread.chats.length - showing

  return left > 0 ? `Show ${Math.min(left, THREAD_STEP)} more` : null
}
