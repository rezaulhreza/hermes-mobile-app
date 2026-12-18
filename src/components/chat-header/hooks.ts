/**
 * Small subscriptions for the chat header. The store of conversations changes
 * with every streamed token; these hooks read it on each change but give the
 * header a new value only when the part it shows changed.
 */

import { useCallback, useInsertionEffect, useRef, useSyncExternalStore } from 'react'

import { chatHead, type ChatHead, shallowEqual } from '@/core/chat-header'
import type { SessionRow } from '@/core/sessions'
import { $conversations } from '@/store/chat'
import { $sessions } from '@/store/sessions'

interface Readable<S> {
  get(): S
  listen(listener: () => void): () => void
}

/** One value picked from a store. The component draws again only when the value is not `shallowEqual` to the last one. */
function useSelected<S, T>(store: Readable<S>, select: (state: S) => T): T {
  const last = useRef<{ select: (state: S) => T; value: T } | null>(null)
  const subscribe = useCallback((listener: () => void) => store.listen(listener), [store])
  const snapshot = useCallback(() => {
    const value = select(store.get())

    // A new `select` (another chat) must not keep the value of the old one.
    if (last.current && last.current.select === select && shallowEqual(last.current.value, value)) {
      return last.current.value
    }

    last.current = { select, value }

    return value
  }, [store, select])

  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Title, model, reasoning and whether a turn runs: not the text of the answer. */
export function useChatHead(sessionId: string | null): ChatHead {
  const select = useCallback((conversations: ReturnType<typeof $conversations.get>) => chatHead(sessionId ? conversations[sessionId] : undefined), [sessionId])

  return useSelected($conversations, select)
}

/** The row of the session list for this chat (pinned, archived, started), or null when the list does not have it. */
export function useSessionRow(storedId: string): SessionRow | null {
  const select = useCallback((rows: ReturnType<typeof $sessions.get>) => rows.find(row => row.id === storedId) ?? null, [storedId])

  return useSelected($sessions, select)
}

/**
 * A function whose identity never changes and that always calls the latest
 * `handler`. The chat screen draws often; the header gets the same function
 * each time, so it does not draw with it.
 */
export function useEvent<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
  const latest = useRef(handler)

  useInsertionEffect(() => {
    latest.current = handler
  })

  return useCallback((...args: A) => latest.current(...args), [])
}
