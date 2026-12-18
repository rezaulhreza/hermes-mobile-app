/**
 * The state of the search screen. Filled while the screen is open; the screen
 * calls `clearSearch` as it closes, so no words, matches or timer stay.
 */

import { atom, computed } from 'nanostores'

import { type AgentEntry, type SearchScope, searchEverything } from '@/core/search'
import { SEARCH_MIN_CHARS, type SearchHit, sessionSearchPath } from '@/core/sessions'

import { $bots, $defaultBot } from './bots'
import { currentApi } from './link'
import { $sessions } from './sessions'

export const $searchQuery = atom('')
export const $searchScope = atom<SearchScope>('all')
const $searchHits = atom<SearchHit[]>([])

const $agents = computed($bots, bots => (bots ?? []).map((bot): AgentEntry => ({ name: bot.name, title: bot.title, description: bot.description })))

const $defaultTitle = computed([$bots, $defaultBot], (bots, name) => bots?.find(bot => bot.name === name)?.title ?? 'Hermes')

export const $searchSections = computed([$searchQuery, $searchScope, $sessions, $searchHits, $agents, $defaultTitle], (query, scope, sessions, hits, agents, defaultAgent) =>
  searchEverything({ query, scope, sessions, hits, agents, defaultAgent })
)

const WAIT_MS = 250
let timer: ReturnType<typeof setTimeout> | null = null
let asked = 0

/** Ask the host for message matches a moment after the last key. An answer for older words is dropped. */
function searchMessages(): void {
  const query = $searchQuery.get().trim()
  const scope = $searchScope.get()

  if (timer) {
    clearTimeout(timer)
    timer = null
  }

  const call = ++asked

  if (query.length < SEARCH_MIN_CHARS || (scope !== 'all' && scope !== 'messages')) {
    $searchHits.set([])

    return
  }

  timer = setTimeout(() => {
    timer = null
    currentApi()
      ?.request<{ results?: SearchHit[] }>({ path: sessionSearchPath(query) })
      .then(result => {
        if (call === asked) {
          $searchHits.set(result.results ?? [])
        }
      })
      .catch(() => {
        if (call === asked) {
          $searchHits.set([])
        }
      })
  }, WAIT_MS)
}

export function setSearchQuery(query: string): void {
  $searchQuery.set(query)
  searchMessages()
}

export function setSearchScope(scope: SearchScope): void {
  $searchScope.set(scope)
  searchMessages()
}

export function clearSearch(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }

  asked++
  $searchQuery.set('')
  $searchScope.set('all')
  $searchHits.set([])
}
