/**
 * The chats in which a bot finished its work while this phone watched, for
 * the "Earlier" part of the notification panel. The host does not keep such
 * a list, so the phone keeps one in memory: it is new each time the app
 * starts, and it is emptied when the workspace changes.
 */

import { atom } from 'nanostores'

import { type Finished, keepFinished, newlyFinished } from '@/core/inbox'

import { $liveSessions, $sessions } from './sessions'

export const $finished = atom<Finished[]>([])

let before = $liveSessions.get()

$liveSessions.listen(after => {
  const fresh = newlyFinished(before, after, $sessions.get(), Date.now())

  before = after

  if (fresh.length) {
    $finished.set(keepFinished($finished.get(), fresh))
  }
})

/** The user read them: the panel lets them go. */
export function clearFinished(): void {
  $finished.set([])
}
