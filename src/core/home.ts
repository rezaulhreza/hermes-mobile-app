/**
 * The Agents home: the conversations grouped by the agent (the bot) they
 * belong to. Each agent is one header (its face, its name, what it does now,
 * how many chats it has unread) that folds its newest chats open and shut,
 * with "All chats" under them for the screen of that agent. This file has
 * the rules with no screen in them.
 *
 * Speed: everything here is one pass over the chats, or a pass over one
 * agent. The screen calls it when the data changes, never on a scroll.
 */

import { type Bot, BOT_CHAT_TITLE, botMark, type ReadMarks } from './bots'
import { lastAt, needsYou } from './catch-up'
import type { FaceMood } from './face'
import { relativeTime } from './format'
import type { MenuItem } from './menu'
import { type LiveState, rowProfile, type SessionRow, sessionTitle, type SessionWork } from './sessions'

/** What an agent does now. `waiting`: a chat needs the user. `replying`: a turn runs. `working`: helpers or jobs run with no turn. */
export type BotState = 'waiting' | 'replying' | 'working'

// ---------------------------------------------------------------------------
// The view: what the list shows and in which order. Saved per workspace.

export type ShowFilter = 'all' | 'unread' | 'needs-you'
export type SortBy = 'updated' | 'created'
export type Activity = 'all' | 'day' | 'week' | 'month'
export type GroupBy = 'agent' | 'date'

/** The choices of one agent's "…" menu. */
export interface AgentView {
  show: ShowFilter
  sort: SortBy
  activity: Activity
}

/** The choices of the view options menu. `agents` holds an agent whose own menu changed a choice. */
export interface HomeView extends AgentView {
  group: GroupBy
  agents: Record<string, AgentView>
}

export const DEFAULT_AGENT_VIEW: AgentView = { show: 'all', sort: 'updated', activity: 'all' }
export const DEFAULT_HOME_VIEW: HomeView = { ...DEFAULT_AGENT_VIEW, group: 'agent', agents: {} }

const SHOWS: readonly ShowFilter[] = ['all', 'unread', 'needs-you']
const SORTS: readonly SortBy[] = ['updated', 'created']
const ACTIVITIES: readonly Activity[] = ['all', 'day', 'week', 'month']
const GROUPS: readonly GroupBy[] = ['agent', 'date']

const pick = <T extends string>(value: unknown, from: readonly T[], fallback: T): T => (from.includes(value as T) ? (value as T) : fallback)

function agentViewOf(value: unknown): AgentView {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>

  return { show: pick(v.show, SHOWS, 'all'), sort: pick(v.sort, SORTS, 'updated'), activity: pick(v.activity, ACTIVITIES, 'all') }
}

/** A saved view, read with care: an unknown or broken value is the default. */
export function homeViewOf(value: unknown): HomeView {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const agents = v.agents && typeof v.agents === 'object' ? (v.agents as Record<string, unknown>) : {}

  return {
    ...agentViewOf(v),
    group: pick(v.group, GROUPS, 'agent'),
    agents: Object.fromEntries(Object.entries(agents).map(([key, view]) => [key, agentViewOf(view)]))
  }
}

/** The view one agent uses: its own choices, else the choices of the whole list. */
export function agentViewFor(view: HomeView, key: string): AgentView {
  return view.agents[key] ?? { show: view.show, sort: view.sort, activity: view.activity }
}

/** The view after one choice in an agent's menu. A choice equal to the list's own drops the agent's entry. */
export function withAgentView(view: HomeView, key: string, change: Partial<AgentView>): HomeView {
  const next = { ...agentViewFor(view, key), ...change }
  const agents = { ...view.agents }

  if (next.show === view.show && next.sort === view.sort && next.activity === view.activity) {
    delete agents[key]
  } else {
    agents[key] = next
  }

  return { ...view, agents }
}

/** True when the view hides nothing and orders as the defaults do: "Reset to defaults" has nothing to do. */
export function isDefaultView(view: HomeView): boolean {
  return view.show === 'all' && view.sort === 'updated' && view.activity === 'all' && view.group === 'agent' && !Object.keys(view.agents).length
}

const ACTIVITY_SECONDS: Record<Activity, number> = { all: Infinity, day: 86_400, week: 7 * 86_400, month: 30 * 86_400 }

const createdAt = (row: SessionRow) => row.started_at ?? row.last_active ?? 0

// ---------------------------------------------------------------------------
// The groups.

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
  /** Chats that wait for the user: a request, or a turn that waits. */
  needsYou: number
  /** Its chats in the order of its view: the ones that work or wait first, then pinned, then by the sort. */
  chats: SessionRow[]
  /** Its newest chat of all, before any filter: the line under its name. */
  newest?: SessionRow
  /** Unix seconds of its newest activity. */
  lastActive: number
}

export interface ThreadInput {
  rows: readonly SessionRow[]
  bots: readonly Bot[]
  live: Readonly<Record<string, LiveState>>
  work: Readonly<Record<string, SessionWork>>
  read: ReadMarks
  /** The ids of chats with a request that waits for the user. */
  asking?: ReadonlySet<string>
  /**
   * A channel, a project or the archive narrows the list: an agent shows
   * only with a chat that matches, and its own long chat (which is in none
   * of those) stays out.
   */
  narrowed: boolean
  view?: HomeView
  now?: number
}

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

/** The chats of one agent that its view shows, in its order. Sorts in place: give it a copy. */
export function viewChats(
  rows: SessionRow[],
  view: AgentView,
  live: Readonly<Record<string, LiveState>>,
  asking?: ReadonlySet<string>,
  now = Date.now()
): SessionRow[] {
  const since = now / 1000 - ACTIVITY_SECONDS[view.activity]
  const shown = rows.filter(
    row => (view.show === 'all' || (view.show === 'unread' ? row.unread : needsYou(row, live, asking))) && (view.activity === 'all' || lastAt(row) >= since)
  )
  const key = view.sort === 'created' ? createdAt : lastAt
  const rank = (row: SessionRow) => (live[row.id] || asking?.has(row.id) ? 0 : row.pinned ? 1 : 2)

  return shown.sort((a, b) => rank(a) - rank(b) || key(b) - key(a))
}

/** The agents of the home, each with its chats, in the order the home shows them: pinned agents first, put-away agents last, the rest by their newest activity. */
export function botThreads({ rows, bots, live, work, read, asking, narrowed, view = DEFAULT_HOME_VIEW, now = Date.now() }: ThreadInput): BotThread[] {
  const main = bots.find(bot => bot.isDefault)?.name ?? 'default'
  const byKey = new Map<string, SessionRow[]>()

  for (const row of rows) {
    const key = rowProfile(row) ?? main
    const list = byKey.get(key)

    if (list) {
      list.push(row)
    } else {
      byKey.set(key, [row])
    }
  }

  const byName = new Map(bots.map(bot => [bot.name, bot]))
  const keys = [...bots.map(bot => bot.name), ...[...byKey.keys()].filter(key => !byName.has(key))]

  const threads = keys.flatMap((key): BotThread[] => {
    const bot = byName.get(key)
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

    let unread = 0
    let waiting = 0
    let replying = false
    let busy = Boolean(bot?.working)
    let newest: SessionRow | undefined

    for (const row of chats) {
      unread += row.unread ? 1 : 0
      waiting += needsYou(row, live, asking) ? 1 : 0
      replying ||= live[row.id] === 'working'
      busy ||= Boolean(work[row.id])

      if (!newest || lastAt(row) > lastAt(newest)) {
        newest = row
      }
    }

    const state: BotState | undefined = waiting || mark.live === 'waiting' ? 'waiting' : replying ? 'replying' : busy || mark.live === 'working' ? 'working' : undefined

    return [
      {
        key,
        bot,
        title: bot?.title ?? key.charAt(0).toUpperCase() + key.slice(1),
        state,
        mood: state === 'replying' ? 'think' : state === 'working' ? 'work' : 'idle',
        unread,
        needsYou: waiting,
        chats: viewChats(chats, agentViewFor(view, key), live, asking, now),
        newest,
        lastActive: Math.max(bot?.lastActive ?? 0, newest ? lastAt(newest) : 0)
      }
    ]
  })

  const rank = (thread: BotThread) => (thread.bot?.pinned ? 0 : thread.bot?.hidden ? 2 : 1)

  return threads.sort((a, b) => rank(a) - rank(b) || b.lastActive - a.lastActive || a.title.localeCompare(b.title))
}

/** The title of a chat as a person reads it: the long chat of an agent is "Chat with <agent>". */
export function chatTitle(row: SessionRow, agentTitle: string): string {
  return row.title?.trim() === BOT_CHAT_TITLE ? `Chat with ${agentTitle}` : sessionTitle(row)
}

/** The line under the name of an agent: its newest chat and when. No count: a count of chats jumped as pages loaded. */
export function threadLine(thread: BotThread, now = Date.now()): string {
  const newest = thread.newest

  if (!newest) {
    return 'No chats yet'
  }

  const when = lastAt(newest) ? relativeTime(lastAt(newest), now) : ''
  const title = chatTitle(newest, thread.title)

  return when ? `${title} · ${when}` : title
}

/**
 * The agents that are open. With nothing saved for this workspace, the first
 * agent is open.
 */
export function openThreads(saved: readonly string[] | undefined, threads: readonly BotThread[]): Set<string> {
  return new Set(saved ?? threads.slice(0, 1).map(thread => thread.key))
}

/** The agents to save as open after a tap on one chevron. */
export function toggledThreads(open: ReadonlySet<string>, key: string): string[] {
  return open.has(key) ? [...open].filter(other => other !== key) : [...open, key]
}

/** How many chats an open agent shows on the home. "All chats" opens the rest on the agent's own screen. */
export const THREAD_FIRST = 3

// ---------------------------------------------------------------------------
// The rows of the list: one flat array, so the list draws only what is on screen.

export type HomeItem =
  | { kind: 'agent'; key: string; thread: BotThread; open: boolean }
  | { kind: 'chat'; key: string; row: SessionRow; agent: BotThread; last: boolean }
  | { kind: 'all'; key: string; agent: BotThread }
  | { kind: 'empty'; key: string; agent: BotThread }
  | { kind: 'day'; key: string; title: string }

/** The rows of the list grouped by agent: each header, then the first chats of an open agent and its "All chats". */
export function agentItems(threads: readonly BotThread[], open: ReadonlySet<string>): HomeItem[] {
  const items: HomeItem[] = []

  for (const thread of threads) {
    const isOpen = open.has(thread.key)

    items.push({ kind: 'agent', key: `a:${thread.key}`, thread, open: isOpen })

    if (!isOpen) {
      continue
    }

    const first = thread.chats.slice(0, THREAD_FIRST)

    first.forEach((row, index) => items.push({ kind: 'chat', key: `c:${row.id}`, row, agent: thread, last: index === first.length - 1 }))
    items.push(thread.chats.length ? { kind: 'all', key: `all:${thread.key}`, agent: thread } : { kind: 'empty', key: `e:${thread.key}`, agent: thread })
  }

  return items
}

export type DayGroup = 'unread' | 'today' | 'week' | 'earlier'

export const DAY_TITLE: Record<DayGroup, string> = { unread: 'Unread', today: 'Today', week: 'This week', earlier: 'Earlier' }

/** Which day group a chat falls in. `today` is the calendar day of the phone; `week` the six days before. */
export function dayGroup(row: SessionRow, now: number, unreadFirst: boolean): DayGroup {
  if (unreadFirst && row.unread) {
    return 'unread'
  }

  const start = new Date(now)

  start.setHours(0, 0, 0, 0)
  const at = lastAt(row) * 1000

  return at >= start.getTime() ? 'today' : at >= start.getTime() - 6 * 86_400_000 ? 'week' : 'earlier'
}

/**
 * Chats in day groups, in the order given. `unreadFirst` puts every unread
 * chat in one group on top, the way the screen of one agent shows them.
 */
export function dayGroups(rows: readonly SessionRow[], now: number, unreadFirst: boolean): { group: DayGroup; rows: SessionRow[] }[] {
  const groups: Record<DayGroup, SessionRow[]> = { unread: [], today: [], week: [], earlier: [] }

  for (const row of rows) {
    groups[dayGroup(row, now, unreadFirst)].push(row)
  }

  return (['unread', 'today', 'week', 'earlier'] as const).filter(group => groups[group].length).map(group => ({ group, rows: groups[group] }))
}

/** The rows of the list grouped by day across every agent, with each chat's agent beside it. */
export function dateItems(threads: readonly BotThread[], view: HomeView, now: number): HomeItem[] {
  const agentOf = new Map<string, BotThread>()
  const rows: SessionRow[] = []

  for (const thread of threads) {
    for (const row of thread.chats) {
      agentOf.set(row.id, thread)
      rows.push(row)
    }
  }

  const key = view.sort === 'created' ? createdAt : lastAt

  rows.sort((a, b) => key(b) - key(a))

  return dayGroups(rows, now, false).flatMap(({ group, rows: list }): HomeItem[] => [
    { kind: 'day', key: `d:${group}`, title: DAY_TITLE[group] },
    ...list.map((row, index): HomeItem => ({ kind: 'chat', key: `c:${row.id}`, row, agent: agentOf.get(row.id) as BotThread, last: index === list.length - 1 }))
  ])
}

/** The day groups of one agent's screen as flat rows: a heading, then its chats. */
export function agentScreenItems(rows: readonly SessionRow[], now: number): ({ kind: 'day'; key: string; title: string } | { kind: 'chat'; key: string; row: SessionRow })[] {
  return dayGroups(rows, now, true).flatMap(({ group, rows: list }) => [
    { kind: 'day' as const, key: `d:${group}`, title: DAY_TITLE[group] },
    ...list.map(row => ({ kind: 'chat' as const, key: `c:${row.id}`, row }))
  ])
}

/** Chats whose title or first words hold the text, case ignored. */
export function searchChats(rows: readonly SessionRow[], query: string): SessionRow[] {
  const needle = query.trim().toLowerCase()

  return needle ? rows.filter(row => `${row.title ?? ''} ${row.preview ?? ''} ${row.last?.text ?? ''}`.toLowerCase().includes(needle)) : [...rows]
}

// ---------------------------------------------------------------------------
// The menus.


const SHOW_TITLE: Record<ShowFilter, string> = { all: 'All', unread: 'Unread', 'needs-you': 'Needs you' }
const SORT_TITLE: Record<SortBy, string> = { updated: 'Last updated', created: 'Created' }
const ACTIVITY_TITLE: Record<Activity, string> = { all: 'All', day: 'Today', week: 'Past week', month: 'Past month' }
const GROUP_TITLE: Record<GroupBy, string> = { agent: 'Agent', date: 'Date' }

function choiceMenu<T extends string>(prefix: string, title: string, icon: string, titles: Record<T, string>, current: T): MenuItem {
  return {
    id: prefix,
    title,
    icon,
    subtitle: titles[current],
    children: (Object.keys(titles) as T[]).map(value => ({ id: `${prefix}:${value}`, title: titles[value], checked: value === current }))
  }
}

function viewMenu(view: AgentView): MenuItem[] {
  return [
    choiceMenu('show', 'Show', 'line.3.horizontal.decrease', SHOW_TITLE, view.show),
    choiceMenu('sort', 'Sort by', 'arrow.up.arrow.down', SORT_TITLE, view.sort),
    choiceMenu('activity', 'Last activity', 'clock', ACTIVITY_TITLE, view.activity)
  ]
}

/** The "…" menu of one agent. */
export function agentMenu(view: AgentView, agentTitle: string): MenuItem[] {
  return [
    ...viewMenu(view),
    {
      id: 'actions',
      title: '',
      inline: true,
      children: [
        { id: 'new', title: `New chat with ${agentTitle}`, icon: 'square.and.pencil' },
        { id: 'all', title: 'All chats', icon: 'list.bullet' },
        { id: 'profile', title: 'Profile and settings', icon: 'person.crop.circle' }
      ]
    }
  ]
}

/** The view options menu of the home. `archived`: the archive shows. */
export function homeMenu(view: HomeView, archived: boolean): MenuItem[] {
  return [
    choiceMenu('group', 'Group by', 'square.grid.2x2', GROUP_TITLE, view.group),
    choiceMenu('sort', 'Sort by', 'arrow.up.arrow.down', SORT_TITLE, view.sort),
    choiceMenu('activity', 'Last activity', 'clock', ACTIVITY_TITLE, view.activity),
    choiceMenu('show', 'Show', 'line.3.horizontal.decrease', SHOW_TITLE, view.show),
    {
      id: 'more',
      title: '',
      inline: true,
      children: [
        {
          id: 'filters',
          title: 'Channels and projects',
          icon: 'folder',
          children: [
            { id: 'channels', title: 'Channels…', icon: 'bubble.left.and.bubble.right' },
            { id: 'projects', title: 'Projects…', icon: 'folder' }
          ]
        },
        { id: 'archived', title: 'View archived', icon: 'archivebox', checked: archived },
        { id: 'reset', title: 'Reset to defaults', icon: 'arrow.counterclockwise', disabled: isDefaultView(view) && !archived }
      ]
    }
  ]
}

/** The view after a choice in a menu, or null for an id that is not a view choice. */
export function chosenView<V extends AgentView>(view: V, id: string): V | null {
  const [prefix, value] = id.split(':')

  if (prefix === 'show' && SHOWS.includes(value as ShowFilter)) {
    return { ...view, show: value as ShowFilter }
  }

  if (prefix === 'sort' && SORTS.includes(value as SortBy)) {
    return { ...view, sort: value as SortBy }
  }

  if (prefix === 'activity' && ACTIVITIES.includes(value as Activity)) {
    return { ...view, activity: value as Activity }
  }

  if (prefix === 'group' && GROUPS.includes(value as GroupBy) && 'group' in view) {
    return { ...view, group: value as GroupBy }
  }

  return null
}
