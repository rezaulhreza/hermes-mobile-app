/**
 * Every chat of one agent, for the screen of that agent. The home holds the
 * newest pages across all agents; this asks the host for one profile, page
 * by page, so an old chat of a quiet agent is there too. The screen empties
 * it when it closes.
 */

import { atom } from 'nanostores'

import { slimSessionRow } from '@/core/cache'
import { rowsInView, SESSION_PAGE, sessionListPath, type SessionRow, withSessionPage } from '@/core/sessions'

import { currentApi } from './link'
import { $sessionView } from './sessions'

export interface AgentChats {
  /** The profile of the agent. */
  profile: string
  rows: SessionRow[]
  more: boolean
  loading: boolean
}

export const $agentChats = atom<AgentChats | null>(null)

interface SessionList {
  sessions?: SessionRow[]
  total?: number
}

let seq = 0

async function page(profile: string, offset: number): Promise<{ rows: SessionRow[]; more: boolean }> {
  const api = currentApi()

  if (!api) {
    throw new Error('Not connected to a Hermes workspace.')
  }

  const view = $sessionView.get()
  const result = await api.request<SessionList>({ path: sessionListPath(view, { profile, offset }) })
  const rows = rowsInView((result.sessions ?? []).map(slimSessionRow), view)

  return { rows, more: (result.sessions?.length ?? 0) >= SESSION_PAGE && (result.total ?? Infinity) > offset + rows.length }
}

/** Load the first page of an agent's chats. `seed`: the rows the phone has already, shown at once. */
export async function loadAgentChats(profile: string, seed: SessionRow[]): Promise<void> {
  const mine = ++seq

  $agentChats.set({ profile, rows: seed, more: false, loading: true })

  try {
    const first = await page(profile, 0)

    if (mine === seq) {
      $agentChats.set({ profile, rows: first.rows, more: first.more, loading: false })
    }
  } catch {
    // The rows the phone had stay. A pull asks again.
    if (mine === seq) {
      $agentChats.set({ profile, rows: seed, more: false, loading: false })
    }
  }
}

/** The next page, when the list of the agent reaches its end. */
export async function loadMoreAgentChats(): Promise<void> {
  const current = $agentChats.get()

  if (!current || !current.more || current.loading) {
    return
  }

  const mine = seq

  $agentChats.set({ ...current, loading: true })

  try {
    const next = await page(current.profile, current.rows.length)
    const now = $agentChats.get()

    if (mine === seq && now) {
      $agentChats.set({ ...now, rows: withSessionPage(now.rows, next.rows), more: next.more, loading: false })
    }
  } catch {
    const now = $agentChats.get()

    if (mine === seq && now) {
      $agentChats.set({ ...now, loading: false })
    }
  }
}

export function clearAgentChats(): void {
  seq++
  $agentChats.set(null)
}
