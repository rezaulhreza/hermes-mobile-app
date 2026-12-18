/**
 * Values the Agents home, the screen of one agent and Catch up all read:
 * which chats wait for the user, and the counts of the Catch up row. Each
 * atom keeps its last value while the answer is the same, so a screen that
 * reads it draws again only for a real change, not for each streamed word.
 */

import { computed } from 'nanostores'

import { type CatchUpSummary, catchUpSummary, requestsByChat } from '@/core/catch-up'
import { DEFAULT_HOME_VIEW, type HomeView } from '@/core/home'
import type { AgentRequest } from '@/core/requests'

import { $conversations } from './chat'
import { $preferences, setPreference } from './preferences'
import { $requests } from './requests'
import { $liveSessions, $sessions } from './sessions'
import { $activeWorkspace } from './workspaces'

/** The live and stored ids of the chats open on the phone. Changes only when a chat opens or closes, not with its words. */
const $owners = (() => {
  let key = ''
  let last: { sessionId: string; storedId: string }[] = []

  return computed($conversations, conversations => {
    const owners = Object.values(conversations).flatMap(item => (item ? [{ sessionId: item.sessionId, storedId: item.storedId }] : []))
    const next = owners.map(owner => `${owner.sessionId}:${owner.storedId}`).join(',')

    if (next !== key) {
      key = next
      last = owners
    }

    return last
  })
})()

/** The requests that wait, by the stored id of their chat. */
export const $requestsByChat = computed([$requests, $owners], (requests, owners) => requestsByChat<AgentRequest>(requests, owners))

/** The stored ids of the chats with a request that waits. */
export const $asking = computed($requestsByChat, byChat => new Set(byChat.keys()) as ReadonlySet<string>)

/** The counts of the Catch up row. */
export const $catchUpSummary = (() => {
  let last: CatchUpSummary = { unread: 0, needsYou: 0, oldest: null }

  return computed([$sessions, $liveSessions, $asking], (rows, live, asking) => {
    const next = catchUpSummary(rows, live, asking)

    if (next.unread !== last.unread || next.needsYou !== last.needsYou || next.oldest !== last.oldest) {
      last = next
    }

    return last
  })
})()

/** The view options of the home for the workspace on screen. */
export const $homeView = computed([$preferences, $activeWorkspace], (preferences, workspace) => (workspace ? preferences.homeView[workspace.id] : undefined) ?? DEFAULT_HOME_VIEW)

export function setHomeView(view: HomeView): void {
  const workspace = $activeWorkspace.get()

  if (workspace) {
    setPreference('homeView', { ...$preferences.get().homeView, [workspace.id]: view })
  }
}
