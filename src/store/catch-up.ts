/**
 * The Catch up screen: the queue of cards, taken once as the screen opens,
 * and what each card does on the host (read, unread again, a reply). The
 * screen empties it when it closes.
 */

import { atom } from 'nanostores'

import {
  actOnCard,
  type CardMessage,
  cardMessages,
  type CatchUpAction,
  catchUpQueue,
  type CatchUpState,
  currentCard,
  startCatchUp,
  undoCard
} from '@/core/catch-up'
import { type HistoryPage, historyPagePath } from '@/core/history-page'
import { rowProfile, type SessionRow } from '@/core/sessions'

import { closeConversation, resumeConversation, sendDraft } from './chat'
import { $asking } from './home'
import { currentApi } from './link'
import { $liveSessions, $sessions, markSessionRead, markSessionUnread } from './sessions'

export const $catchUp = atom<CatchUpState | null>(null)

/** The last messages of each card, by stored id. Kept only while the screen is open. */
export const $cardMessages = atom<Readonly<Record<string, CardMessage[]>>>({})

const asked = new Set<string>()

export function openCatchUp(): void {
  asked.clear()
  $cardMessages.set({})
  $catchUp.set(startCatchUp(catchUpQueue($sessions.get(), $liveSessions.get(), $asking.get())))
}

export function closeCatchUp(): void {
  asked.clear()
  $catchUp.set(null)
  $cardMessages.set({})
}

/** Read or keep the card on top. A read is marked on the host at once. */
export function actCatchUp(action: CatchUpAction): void {
  const state = $catchUp.get()
  const card = state && currentCard(state)

  if (!state || !card) {
    return
  }

  $catchUp.set(actOnCard(state, action))

  if (action === 'read') {
    void markSessionRead(card.row.id, rowProfile(card.row))
  }
}

/** Bring the last card back. A card that was read counts as unread again. */
export function undoCatchUp(): void {
  const state = $catchUp.get()
  const undone = state && undoCard(state)

  if (!undone) {
    return
  }

  $catchUp.set(undone.state)

  if (undone.action === 'read') {
    void markSessionUnread(undone.item.row, false).catch(() => {
      // The next list from the host says what it knows.
    })
  }
}

/** Load the last messages of a card once. The screen asks for the card on top and the one under it. */
export async function loadCardMessages(row: SessionRow): Promise<void> {
  const api = currentApi()

  if (!api || asked.has(row.id)) {
    return
  }

  asked.add(row.id)

  try {
    const page = await api.request<HistoryPage>({ path: historyPagePath(row.id, 0), profile: rowProfile(row) })

    // The screen may have closed while the page came.
    if ($catchUp.get()) {
      $cardMessages.set({ ...$cardMessages.get(), [row.id]: cardMessages(page.messages ?? []) })
    }
  } catch {
    // The card keeps the last line the list knows.
  }
}

/** Send a reply from a card: the chat opens on the host and takes the message. The screen then reads the card. */
export async function replyToCard(row: SessionRow, text: string): Promise<void> {
  const profile = rowProfile(row)
  const sessionId = await resumeConversation(row.id, row.title ?? '', profile)

  try {
    await sendDraft(sessionId, text)
  } finally {
    // The phone does not show this chat: it forgets the live copy, as a closed chat screen does.
    closeConversation(sessionId)
  }
}
