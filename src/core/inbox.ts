/**
 * The notification panel of the Chats home: what needs the user, what runs
 * now, and which bots finished. The bell on the home counts what needs the
 * user: the open requests and the routines that failed. A routine that ran
 * well is not news, so the panel does not list it.
 */

import type { Bot } from './bots'
import type { Schedule } from './cron'
import type { FaceMood } from './face'
import { clockWords } from './format'
import type { AgentRequest } from './requests'
import { routineFailed } from './routines'
import { type LiveState, rowProfile, type SessionRow, sessionTitle, type SessionWork, workWords } from './sessions'

export type InboxFilter = 'all' | 'need' | 'running' | 'bots'

export const INBOX_FILTERS: readonly { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'need', label: 'Needs you' },
  { id: 'running', label: 'Running' },
  { id: 'bots', label: 'Bots' }
]

/** Where a tap on an item goes: a chat, or a routine on the Routines tab. */
export type InboxTarget = { chat: { id: string; title: string; profile?: string } } | { routine: { id: string; profile: string } }

export interface InboxItem {
  id: string
  tone: 'failed' | 'running' | 'done'
  title: string
  line: string
  /** "10:00 am", "now", or empty. */
  when: string
  /** The profile of the bot it is about, for its face. */
  profile?: string
  mood: FaceMood
  target: InboxTarget
}

/** A conversation in which a bot was at work and then stopped, seen by this phone. */
export interface Finished {
  id: string
  title: string
  profile?: string
  /** Unix milliseconds. */
  at: number
}

/** How many finished bots the panel keeps. */
export const FINISHED_KEPT = 12

export const failedRoutines = (schedules: readonly Schedule[] | null): Schedule[] => (schedules ?? []).filter(routineFailed)

/** The number on the bell: the requests that wait and the routines that failed. */
export function bellCount(requests: readonly AgentRequest[], schedules: readonly Schedule[] | null): number {
  return requests.length + failedRoutines(schedules).length
}

/** What a request asks, after the name of its bot: "asks to run a command". */
export function requestKindWords(request: AgentRequest): string {
  switch (request.kind) {
    case 'approval':
      return 'asks to run a command'
    case 'clarify':
      return 'has a question'
    case 'value':
      return 'needs a value'
    case 'login':
      return 'needs a login'
  }
}

/**
 * The profile of the bot a request comes from. A request names its live
 * session; an open conversation knows its profile, and a row of the list
 * knows it when the ids are the same. Null when neither knows: the card then
 * shows no face, not the wrong one.
 */
export function requestProfile(request: AgentRequest, conversations: readonly { sessionId: string; storedId: string; profile?: string }[], rows: readonly SessionRow[], main: string): string | null {
  const conversation = conversations.find(item => item.sessionId === request.sessionId || item.storedId === request.sessionId)

  if (conversation) {
    return conversation.profile || main
  }

  const row = rows.find(item => item.id === request.sessionId)

  return row ? (rowProfile(row) ?? main) : null
}

const titleOf = (bots: readonly Bot[], profile: string | undefined, main: string) => bots.find(bot => bot.name === (profile ?? main))?.title ?? (profile ? profile.charAt(0).toUpperCase() + profile.slice(1) : 'Hermes')

export function failedItems(schedules: readonly Schedule[] | null): InboxItem[] {
  return failedRoutines(schedules).map(schedule => ({
    id: `failed:${schedule.profile}:${schedule.id}`,
    tone: 'failed',
    title: schedule.name,
    line: schedule.lastError ? schedule.lastError.split('\n')[0].trim() : 'The last run failed.',
    when: schedule.lastRunAt ? clockWords(new Date(schedule.lastRunAt)) : '',
    profile: schedule.profile,
    mood: 'idle',
    target: { routine: { id: schedule.id, profile: schedule.profile } }
  }))
}

export interface RunningInput {
  rows: readonly SessionRow[]
  bots: readonly Bot[]
  live: Readonly<Record<string, LiveState>>
  work: Readonly<Record<string, SessionWork>>
  schedules: readonly Schedule[] | null
}

/** What runs now: a bot that replies, a chat with helpers or jobs left, a routine in flight, a bot at work on a task. */
export function runningItems({ rows, bots, live, work, schedules }: RunningInput): InboxItem[] {
  const main = bots.find(bot => bot.isDefault)?.name ?? 'default'
  const chats = rows.flatMap((row): InboxItem[] => {
    const profile = rowProfile(row)
    const target = { chat: { id: row.id, title: sessionTitle(row), profile } }

    if (live[row.id] === 'working') {
      return [{ id: `reply:${row.id}`, tone: 'running', title: `${titleOf(bots, profile, main)} is replying`, line: sessionTitle(row), when: 'now', profile: profile ?? main, mood: 'think', target }]
    }

    const words = workWords(work[row.id])

    return words ? [{ id: `work:${row.id}`, tone: 'running', title: sessionTitle(row), line: words, when: 'now', profile: profile ?? main, mood: 'work', target }] : []
  })
  const routines = (schedules ?? [])
    .filter(schedule => schedule.running)
    .map(
      (schedule): InboxItem => ({
        id: `routine:${schedule.profile}:${schedule.id}`,
        tone: 'running',
        title: schedule.name,
        line: 'A routine is running',
        when: 'now',
        profile: schedule.profile,
        mood: 'work',
        target: { routine: { id: schedule.id, profile: schedule.profile } }
      })
    )
  // A bot at work on a task outside a chat that shows here already.
  const busy = new Set(chats.map(item => item.profile))
  const tasks = bots
    .filter(bot => bot.working && !busy.has(bot.name))
    .map(
      (bot): InboxItem => ({
        id: `task:${bot.name}`,
        tone: 'running',
        title: `${bot.title} is working`,
        line: 'On a task of its own',
        when: 'now',
        profile: bot.name,
        mood: 'work',
        target: { chat: { id: bot.chatId ?? '', title: bot.title, profile: bot.isDefault ? undefined : bot.name } }
      })
    )
    .filter(item => 'chat' in item.target && item.target.chat.id)

  return [...chats, ...routines, ...tasks]
}

export function finishedItems(finished: readonly Finished[], bots: readonly Bot[], now = Date.now()): InboxItem[] {
  const main = bots.find(bot => bot.isDefault)?.name ?? 'default'

  return finished.map(item => ({
    id: `done:${item.id}`,
    tone: 'done',
    title: `${titleOf(bots, item.profile, main)} finished`,
    line: item.title,
    when: now - item.at < 60_000 ? 'now' : clockWords(new Date(item.at)),
    profile: item.profile ?? main,
    mood: 'idle',
    target: { chat: { id: item.id, title: item.title, profile: item.profile } }
  }))
}

/**
 * The conversations that stopped working between two looks at the host,
 * newest first. A chat that now waits for the user did not finish: it needs
 * the user, and the panel shows its request.
 */
export function newlyFinished(before: Readonly<Record<string, LiveState>>, after: Readonly<Record<string, LiveState>>, rows: readonly SessionRow[], now: number): Finished[] {
  return Object.keys(before)
    .filter(id => before[id] === 'working' && !after[id])
    .map(id => {
      const row = rows.find(item => item.id === id)

      return { id, title: row ? sessionTitle(row) : 'A chat', profile: row ? rowProfile(row) : undefined, at: now }
    })
}

/** The list kept after new finished chats: newest first, one entry per chat, at most `FINISHED_KEPT`. */
export function keepFinished(kept: readonly Finished[], fresh: readonly Finished[]): Finished[] {
  const ids = new Set(fresh.map(item => item.id))

  return [...fresh, ...kept.filter(item => !ids.has(item.id))].slice(0, FINISHED_KEPT)
}

/** How many items each chip of the panel stands for. */
export function inboxCounts(requests: number, failed: number, running: number, done: number): Record<InboxFilter, number> {
  return { all: requests + failed + running + done, need: requests + failed, running, bots: done }
}

/** Which sections a chip shows. */
export function inboxShows(filter: InboxFilter): { need: boolean; failed: boolean; running: boolean; done: boolean } {
  return { need: filter === 'all' || filter === 'need', failed: filter === 'all' || filter === 'need', running: filter === 'all' || filter === 'running', done: filter === 'all' || filter === 'bots' }
}

export interface ConversationOwner {
  sessionId: string
  storedId: string
  profile?: string
}

/**
 * Which bot owns each open chat, for the faces of the request cards. The last
 * list comes back while no chat opened, closed or changed bot, so a token of an
 * answer does not draw the inbox again.
 */
export function conversationOwners(conversations: readonly ConversationOwner[], last: readonly ConversationOwner[]): readonly ConversationOwner[] {
  const next = conversations.map(({ sessionId, storedId, profile }) => ({ sessionId, storedId, profile }))
  const same =
    next.length === last.length && next.every((owner, index) => owner.sessionId === last[index].sessionId && owner.storedId === last[index].storedId && owner.profile === last[index].profile)

  return same ? last : next
}
