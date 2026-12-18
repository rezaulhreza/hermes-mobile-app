/**
 * Catch up: every chat that is unread or needs the user, across all agents,
 * one card at a time. An old unread chat can no longer hide under newer ones.
 *
 * The order: chats that need the user first, the newest of them first; then
 * unread chats, the oldest first, so the longest wait is read first.
 *
 * The screen takes the queue once as it opens, so a card does not move while
 * the user reads it. Each card is read (marked read) or kept (left unread);
 * Undo brings the last card back.
 */

import { dayWords, previewLine } from './format'
import { pageMessages, type StoredMessage } from './history-page'
import type { LiveState, SessionRow } from './sessions'

/** Unix seconds of the last activity of a chat. */
export const lastAt = (row: SessionRow) => row.last_active ?? row.started_at ?? 0

/** True when the chat waits for the user: a turn that waits, or a request on the phone. */
export function needsYou(row: SessionRow, live: Readonly<Record<string, LiveState>>, asking?: ReadonlySet<string>): boolean {
  return live[row.id] === 'waiting' || Boolean(asking?.has(row.id))
}

export type CatchUpReason = 'needs-you' | 'unread'

export interface CatchUpItem {
  row: SessionRow
  reason: CatchUpReason
}

/** The chats to catch up on, in card order. One pass over the chats. */
export function catchUpQueue(rows: readonly SessionRow[], live: Readonly<Record<string, LiveState>>, asking?: ReadonlySet<string>): CatchUpItem[] {
  const asks: SessionRow[] = []
  const unread: SessionRow[] = []

  for (const row of rows) {
    if (row.archived) {
      continue
    }

    if (needsYou(row, live, asking)) {
      asks.push(row)
    } else if (row.unread) {
      unread.push(row)
    }
  }

  asks.sort((a, b) => lastAt(b) - lastAt(a))
  unread.sort((a, b) => lastAt(a) - lastAt(b))

  return [...asks.map(row => ({ row, reason: 'needs-you' as const })), ...unread.map(row => ({ row, reason: 'unread' as const }))]
}

export interface CatchUpSummary {
  unread: number
  needsYou: number
  /** Unix seconds of the oldest chat in the queue, or null for none. */
  oldest: number | null
}

/** The counts of the Catch up row. Equal summaries are equal by value, so a screen can skip a draw. */
export function catchUpSummary(rows: readonly SessionRow[], live: Readonly<Record<string, LiveState>>, asking?: ReadonlySet<string>): CatchUpSummary {
  let unread = 0
  let waiting = 0
  let oldest: number | null = null

  for (const row of rows) {
    if (row.archived) {
      continue
    }

    const asks = needsYou(row, live, asking)

    if (!asks && !row.unread) {
      continue
    }

    waiting += asks ? 1 : 0
    unread += asks ? 0 : 1

    const at = lastAt(row)

    if (at && (oldest === null || at < oldest)) {
      oldest = at
    }
  }

  return { unread, needsYou: waiting, oldest }
}

/** "3 unread · 2 need you · oldest 12 Mar", or null when there is nothing to catch up on. */
export function catchUpLine(summary: CatchUpSummary, now = Date.now()): string | null {
  if (!summary.unread && !summary.needsYou) {
    return null
  }

  return [
    summary.unread ? `${summary.unread} unread` : '',
    summary.needsYou ? `${summary.needsYou} ${summary.needsYou === 1 ? 'needs' : 'need'} you` : '',
    summary.oldest ? `oldest ${dayWords(new Date(summary.oldest * 1000), new Date(now))}` : ''
  ]
    .filter(Boolean)
    .join(' · ')
}

export type CatchUpAction = 'read' | 'kept'

export interface CatchUpState {
  queue: readonly CatchUpItem[]
  /** The card on top: the first one not yet read or kept. */
  index: number
  /** What the user did with each card before `index`, in order. */
  done: readonly CatchUpAction[]
}

export function startCatchUp(queue: readonly CatchUpItem[]): CatchUpState {
  return { queue, index: 0, done: [] }
}

/** The card on top, or null at the end. */
export function currentCard(state: CatchUpState): CatchUpItem | null {
  return state.queue[state.index] ?? null
}

/** How many cards are left, the one on top too. */
export function cardsLeft(state: CatchUpState): number {
  return Math.max(0, state.queue.length - state.index)
}

/** Read or keep the card on top: the next card comes up. Nothing at the end. */
export function actOnCard(state: CatchUpState, action: CatchUpAction): CatchUpState {
  if (!currentCard(state)) {
    return state
  }

  return { ...state, index: state.index + 1, done: [...state.done, action] }
}

/** Bring the last card back. Returns the card and what had been done to it, so the store can undo a read. */
export function undoCard(state: CatchUpState): { state: CatchUpState; item: CatchUpItem; action: CatchUpAction } | null {
  if (!state.index) {
    return null
  }

  const index = state.index - 1

  return { state: { ...state, index, done: state.done.slice(0, -1) }, item: state.queue[index], action: state.done[index] }
}

/** How many cards were read: the line of the end, "5 chats read". */
export function readCount(state: CatchUpState): number {
  return state.done.filter(action => action === 'read').length
}

/** The words of the end card. */
export function caughtUpLine(state: CatchUpState, stillAsking: number): string {
  const read = readCount(state)
  const kept = state.done.length - read

  return [
    read ? `${read} ${read === 1 ? 'chat' : 'chats'} read.` : '',
    kept ? `${kept} kept unread.` : '',
    stillAsking ? `${stillAsking} still ${stillAsking === 1 ? 'needs' : 'need'} you.` : 'Nothing needs you.'
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * Where a swipe of a card ends. `dx` is the distance, `vx` the speed at the
 * release. A short or slow move springs back. Runs on the UI thread.
 */
export function swipeOutcome(dx: number, vx: number, width: number): CatchUpAction | null {
  'worklet'

  const far = Math.abs(dx) > width * 0.3
  const fast = Math.abs(vx) > 800 && Math.abs(dx) > 24

  if (!far && !fast) {
    return null
  }

  const right = fast ? vx > 0 : dx > 0

  return right ? 'read' : 'kept'
}

/** A live conversation on the phone: its live session id and the stored id the list knows it by. */
export interface Owner {
  sessionId: string
  storedId: string
}

/**
 * The requests that wait, by the stored id of their chat. A request names
 * the live session; the list knows a chat by its stored id.
 */
export function requestsByChat<R extends { sessionId: string }>(requests: readonly R[], owners: readonly Owner[]): Map<string, R[]> {
  const stored = new Map(owners.map(owner => [owner.sessionId, owner.storedId]))
  const byChat = new Map<string, R[]>()

  for (const request of requests) {
    const id = stored.get(request.sessionId) ?? request.sessionId
    const list = byChat.get(id)

    if (list) {
      list.push(request)
    } else {
      byChat.set(id, [request])
    }
  }

  return byChat
}

export interface CardMessage {
  role: 'user' | 'assistant'
  text: string
}

/** How many of the last messages a card shows. */
export const CARD_MESSAGES = 3

/** The last words of a chat for its card: the user's and the agent's messages, no tool rows, oldest first. */
export function cardMessages(rows: readonly StoredMessage[], count = CARD_MESSAGES): CardMessage[] {
  return pageMessages(rows)
    .flatMap((message): CardMessage[] =>
      (message.role === 'user' || message.role === 'assistant') && typeof message.text === 'string' && message.text.trim() ? [{ role: message.role, text: message.text.trim() }] : []
    )
    .slice(-count)
}

/** The words of a card while its messages load, or for a host that does not give them: the last line the list knows. */
export function cardFallback(row: SessionRow): CardMessage[] {
  if (row.last?.text) {
    return [{ role: row.last.role, text: previewLine(row.last.text) }]
  }

  return row.preview ? [{ role: 'user', text: previewLine(row.preview) }] : []
}
