/**
 * Search everything, as Spotlight: chats by title, messages (the host's own
 * search), agents, actions on the words, and the screens and settings of the
 * app. Pure: the store gives the lists, the screen draws the sections.
 */

import { APPS, type AppIcon, type AppTile } from './apps'
import { type SearchHit, type SessionRow, sessionLine, sessionTitle } from './sessions'

export type SearchScope = 'all' | 'chats' | 'messages' | 'agents' | 'settings'

export const SEARCH_SCOPES: readonly { id: SearchScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'chats', label: 'Chats' },
  { id: 'messages', label: 'Messages' },
  { id: 'agents', label: 'Agents' },
  { id: 'settings', label: 'Settings' }
]

/** A screen or a setting a person can jump to. `where` says where it lives. */
export interface ScreenEntry {
  id: string
  title: string
  where: string
  keywords: string
  icon: AppIcon
  colour: string
  opens: AppTile['opens']
}

const SETTINGS_ICON: AppIcon = { set: 'feather', name: 'settings' }
const GREY = '#8e8e93'

export const SCREENS: readonly ScreenEntry[] = [
  ...APPS.map(app => ({ id: app.id, title: app.title, where: `Apps › ${app.title}`, keywords: app.subtitle, icon: app.icon, colour: app.colour, opens: app.opens })),
  { id: 'settings', title: 'Settings', where: 'Apps', keywords: 'app and account', icon: SETTINGS_ICON, colour: GREY, opens: { path: '/settings' } },
  { id: 'live-voice', title: 'Live voice', where: 'Settings › Voice', keywords: 'call talk speak microphone engine', icon: { set: 'mci', name: 'waveform' }, colour: '#ff375f', opens: { path: '/voice' } },
  { id: 'appearance', title: 'Appearance', where: 'Settings › App', keywords: 'dark light mode theme', icon: { set: 'feather', name: 'sun' }, colour: GREY, opens: { path: '/settings' } },
  { id: 'notifications', title: 'Notifications', where: 'Settings › App', keywords: 'push alerts', icon: { set: 'feather', name: 'bell' }, colour: GREY, opens: { path: '/settings' } },
  { id: 'workspaces', title: 'Workspaces', where: 'Settings', keywords: 'account sign out host switch', icon: SETTINGS_ICON, colour: GREY, opens: { path: '/settings' } },
  { id: 'keys', title: 'API keys', where: 'Settings › For the agent', keywords: 'tokens secrets', icon: { set: 'feather', name: 'key' }, colour: GREY, opens: { path: '/keys' } },
  { id: 'capabilities', title: 'Skills and tools', where: 'Settings › For the agent', keywords: 'capabilities toolsets', icon: { set: 'feather', name: 'tool' }, colour: GREY, opens: { path: '/capabilities' } },
  { id: 'host', title: 'Helper models and memory', where: 'Settings › For the agent', keywords: 'auxiliary endpoints memory', icon: { set: 'feather', name: 'sliders' }, colour: GREY, opens: { path: '/host' } }
]

/** The fields of an agent that search reads and shows. */
export interface AgentEntry {
  name: string
  title: string
  description: string
}

export type SearchAction = 'new-chat' | 'new-routine'

export type SearchResult =
  | { kind: 'chat'; key: string; row: SessionRow; title: string; line: string }
  | { kind: 'message'; key: string; hit: SearchHit; title: string; snippet: string }
  | { kind: 'agent'; key: string; agent: AgentEntry }
  | { kind: 'action'; key: string; action: SearchAction; title: string; subtitle: string }
  | { kind: 'screen'; key: string; entry: ScreenEntry }

export type SectionKey = 'top' | 'recent' | 'chats' | 'messages' | 'agents' | 'actions' | 'screens'

export interface SearchSection {
  key: SectionKey
  title: string
  data: SearchResult[]
}

export interface SearchInput {
  query: string
  scope: SearchScope
  sessions: readonly SessionRow[]
  hits: readonly SearchHit[]
  agents: readonly AgentEntry[]
  /** The title of the agent a new chat goes to. */
  defaultAgent: string
}

/** How many of each kind "All" shows. A scope shows them all. */
const ALL_LIMIT = { chats: 4, messages: 4, agents: 3, screens: 3, recent: 6 } as const

/** Lower case, without accents: "Café" finds "cafe". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** 3: the text starts with the words. 2: a word starts with them. 1: they are inside. 0: no match. */
export function matchScore(text: string, needle: string): number {
  if (!needle) {
    return 0
  }

  const haystack = fold(text)
  const at = haystack.indexOf(needle)

  if (at < 0) {
    return 0
  }

  if (at === 0) {
    return 3
  }

  return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(needle)}`, 'u').test(haystack) ? 2 : 1
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface Scored {
  result: SearchResult
  score: number
}

/** Best first. A tie keeps the order given (the newest chat first). */
function ranked(items: Scored[]): Scored[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.score - a.item.score || a.index - b.index)
    .map(({ item }) => item)
}

function chatResult(row: SessionRow): SearchResult {
  return { kind: 'chat', key: `chat:${row.id}`, row, title: sessionTitle(row), line: sessionLine(row) }
}

export function searchEverything({ query, scope, sessions, hits, agents, defaultAgent }: SearchInput): SearchSection[] {
  const words = query.trim()
  const needle = fold(words)
  const limit = (kind: keyof typeof ALL_LIMIT) => (scope === 'all' ? ALL_LIMIT[kind] : Infinity)
  const wants = (kind: SearchScope) => scope === 'all' || scope === kind

  if (!needle) {
    return emptySections(scope, sessions, agents)
  }

  const chats = wants('chats')
    ? ranked(
        sessions.flatMap(row => {
          const result = chatResult(row)
          const score = Math.max(matchScore(sessionTitle(row), needle) * 2, matchScore(row.preview ?? '', needle))

          return score ? [{ result, score }] : []
        })
      )
    : []

  const agentHits = wants('agents')
    ? ranked(
        agents.flatMap(agent => {
          const score = Math.max(matchScore(agent.title, needle) * 2, matchScore(agent.name, needle) * 2, matchScore(agent.description, needle))

          return score ? [{ result: { kind: 'agent' as const, key: `agent:${agent.name}`, agent }, score }] : []
        })
      )
    : []

  const screens = wants('settings')
    ? ranked(
        SCREENS.flatMap(entry => {
          const score = Math.max(matchScore(entry.title, needle) * 2, matchScore(entry.keywords, needle))

          return score ? [{ result: { kind: 'screen' as const, key: `screen:${entry.id}`, entry }, score }] : []
        })
      )
    : []

  // The host's matches come in its own order. A chat already found by its title shows once.
  const titled = new Set(chats.map(item => (item.result.kind === 'chat' ? item.result.row.id : '')))
  const messages: SearchResult[] = wants('messages')
    ? hits
        .filter((hit, index) => hits.findIndex(other => other.id === hit.id) === index && (scope === 'messages' || !titled.has(hit.id)))
        .map(hit => ({ kind: 'message', key: `message:${hit.id}`, hit, title: sessionTitle(hit), snippet: hit.snippet ?? '' }))
    : []

  let top: SearchResult | null = null

  if (scope === 'all') {
    // The best of the strong kinds; a tie goes to a chat, then an agent, then a screen.
    const best = [chats[0], agentHits[0], screens[0]].reduce<Scored | undefined>((winner, item) => (item && (!winner || item.score > winner.score) ? item : winner), undefined)

    top = best?.result ?? messages[0] ?? null
  }

  const without = (items: SearchResult[]) => items.filter(item => item !== top)
  const sections: SearchSection[] = []
  const add = (key: SectionKey, title: string, data: SearchResult[]) => {
    if (data.length) {
      sections.push({ key, title, data })
    }
  }

  if (top) {
    add('top', 'Top hit', [top])
  }

  add('chats', 'Chats', without(chats.map(item => item.result)).slice(0, limit('chats')))
  add('messages', 'Messages', without(messages).slice(0, limit('messages')))
  add('agents', 'Agents', without(agentHits.map(item => item.result)).slice(0, limit('agents')))

  if (scope === 'all') {
    add('actions', 'Actions', [
      { kind: 'action', key: 'action:new-chat', action: 'new-chat', title: `New chat about “${words}”`, subtitle: `With ${defaultAgent}` },
      { kind: 'action', key: 'action:new-routine', action: 'new-routine', title: 'New routine', subtitle: 'Runs on a schedule' }
    ])
  }

  add('screens', 'Settings and screens', without(screens.map(item => item.result)).slice(0, limit('screens')))

  return sections
}

/** Before the first key: the newest chats, or the whole list of a scope that has one. */
function emptySections(scope: SearchScope, sessions: readonly SessionRow[], agents: readonly AgentEntry[]): SearchSection[] {
  switch (scope) {
    case 'all':
    case 'chats': {
      const data = sessions.slice(0, scope === 'all' ? ALL_LIMIT.recent : sessions.length).map(chatResult)

      return data.length ? [{ key: 'recent', title: 'Recent', data }] : []
    }
    case 'agents':
      return agents.length ? [{ key: 'agents', title: 'Agents', data: agents.map(agent => ({ kind: 'agent', key: `agent:${agent.name}`, agent })) }] : []
    case 'settings':
      return [{ key: 'screens', title: 'Settings and screens', data: SCREENS.map(entry => ({ kind: 'screen', key: `screen:${entry.id}`, entry })) }]
    default:
      return []
  }
}
