/**
 * What the header of a chat shows, and the items of its "…" menu. The header
 * must not draw again while an answer streams, so it reads a small "head" of
 * the conversation, and draws only when that head changes.
 */

import { clockWords, dayWords } from './format'
import type { MenuItem } from './menu'
import { isReasoningLevel, modelLabel, REASONING_LABEL } from './models'

/** The part of a conversation that the header shows. Every field is a primitive, so two heads compare field by field. */
export interface ChatHead {
  title: string
  model: string
  reasoning: string
  running: boolean
  storedId: string
}

export const NO_HEAD: ChatHead = { title: '', model: '', reasoning: '', running: false, storedId: '' }

/** The head of a conversation of the store. A missing conversation has the empty head. */
export function chatHead(conversation: { title?: string; storedId?: string; info?: { model?: string; reasoning_effort?: string }; transcript?: { running?: boolean } } | undefined): ChatHead {
  if (!conversation) {
    return NO_HEAD
  }

  return {
    title: conversation.title ?? '',
    model: conversation.info?.model ?? '',
    reasoning: conversation.info?.reasoning_effort ?? '',
    running: conversation.transcript?.running ?? false,
    storedId: conversation.storedId ?? ''
  }
}

/** True when both objects have the same keys with the same values (`Object.is`). */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) {
    return true
  }

  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false
  }

  const keys = Object.keys(a) as (keyof T)[]

  return keys.length === Object.keys(b).length && keys.every(key => Object.is(a[key], b[key]))
}

/** The name of a reasoning level, or nothing for a level the app does not know (the header then says none). */
export function reasoningWord(level: string): string {
  return isReasoningLevel(level) ? REASONING_LABEL[level] : ''
}

/**
 * The quiet line under the title: "Hermes · Sonnet 5.5 · Medium". The agent
 * is left out when the title is already its name (the long chat of a bot).
 */
export function chatSubtitle({ agent, title, model, reasoning }: { agent: string; title: string; model: string; reasoning: string }): string {
  return [agent && agent !== title ? agent : '', model ? modelLabel(model) : '', reasoningWord(reasoning)].filter(Boolean).join(' · ')
}

/** "started today at 9:12 am", "started yesterday at 6:00 pm", "started 11 Nov". Empty without a time. */
export function startedWords(startedAt: number | null | undefined, now = new Date()): string {
  if (!startedAt) {
    return ''
  }

  const date = new Date(startedAt * 1000)
  const startOfDay = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)

  if (days === 0) {
    return `started today at ${clockWords(date)}`
  }

  if (days === 1) {
    return `started yesterday at ${clockWords(date)}`
  }

  return `started ${dayWords(date, now)}`
}

/** The name of the view of the host's screen. */
export function remoteScreenLabel(holdsScreen: boolean): string {
  return holdsScreen ? 'Remote screen: you have it' : 'Remote screen'
}

/** What the details sheet shows of the host's usage report. A value is there only when the host gives it. */
export interface UsageFacts {
  /** 0 to 100. */
  contextPercent: number | null
  /** "$0.42". */
  cost: string | null
}

export function usageFacts(usage: { context_percent?: number | null; context_max?: number | null; cost_usd?: number | null; cost_status?: string | null } | null | undefined): UsageFacts {
  const percent = usage?.context_percent
  const cost = usage?.cost_usd
  // "unknown": the host has no price for the model. "included": a plan pays, so a cost of $0 would mislead.
  const priced = typeof cost === 'number' && Number.isFinite(cost) && usage?.cost_status !== 'unknown' && usage?.cost_status !== 'included'

  return {
    contextPercent: typeof percent === 'number' && Number.isFinite(percent) && (usage?.context_max ?? 0) > 0 ? Math.max(0, Math.min(100, Math.round(percent))) : null,
    cost: priced ? `$${cost < 0.01 && cost > 0 ? '<0.01' : cost.toFixed(2)}` : null
  }
}

export type ChatMenuId = 'pin' | 'rename' | 'unread' | 'side' | 'branch' | 'export-markdown' | 'export-json' | 'plan' | 'screen' | 'archive' | 'delete'

/**
 * The items of the "…" menu of a chat. The long chat of a bot is found by its
 * title on the host, so it cannot be renamed, archived or deleted from here,
 * and it has no unread mark of the session list.
 */
export function chatMenuItems({ pinned, archived, botChat, holdsScreen }: { pinned: boolean; archived: boolean; botChat: boolean; holdsScreen: boolean }): MenuItem[] {
  const own: MenuItem[] = botChat
    ? [{ id: 'side', title: 'Side chat', icon: 'bubble.left.and.bubble.right' }]
    : [
        { id: 'pin', title: pinned ? 'Unpin' : 'Pin', icon: pinned ? 'pin.slash' : 'pin' },
        { id: 'rename', title: 'Rename', icon: 'pencil' },
        { id: 'unread', title: 'Mark as unread', icon: 'envelope.badge' },
        { id: 'side', title: 'Side chat', icon: 'bubble.left.and.bubble.right' }
      ]
  const work: MenuItem[] = [
    { id: 'branch', title: 'Branch', icon: 'arrow.triangle.branch' },
    {
      id: 'export',
      title: 'Export',
      icon: 'square.and.arrow.up',
      children: [
        { id: 'export-markdown', title: 'Markdown', subtitle: 'To read', icon: 'doc.text' },
        { id: 'export-json', title: 'JSON', subtitle: 'All data', icon: 'curlybraces' }
      ]
    },
    { id: 'plan', title: 'Plan and agents', icon: 'list.bullet' },
    { id: 'screen', title: remoteScreenLabel(holdsScreen), icon: 'display' }
  ]
  const end: MenuItem[] = botChat
    ? []
    : [
        archived ? { id: 'archive', title: 'Move back to the list', icon: 'tray.and.arrow.up' } : { id: 'archive', title: 'Archive', icon: 'archivebox' },
        { id: 'delete', title: 'Delete', icon: 'trash', destructive: true }
      ]

  return [
    { id: 'group-own', title: '', inline: true, children: own },
    { id: 'group-work', title: '', inline: true, children: work },
    ...(end.length ? [{ id: 'group-end', title: '', inline: true, children: end }] : [])
  ]
}
