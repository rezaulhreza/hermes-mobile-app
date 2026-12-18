/** The Apps tiles pinned to the tab bar for the active workspace, saved on this phone. */

import { type Href, router } from 'expo-router'
import { computed } from 'nanostores'

import { type AppId, type AppTile, pinnedApps, pinsFor, togglePin } from '@/core/apps'

import { $preferences, setPreference } from './preferences'
import { $workspaces } from './workspaces'

const $activeId = computed($workspaces, state => state.activeId ?? '')

/** Recomputed only when the pins of the active workspace change, so the tab bar does not render for other preferences. */
const $pinIds = computed([$preferences, $activeId], (preferences, id) => pinsFor(preferences.pinnedApps, id).join(' '))

export const $pinnedApps = computed($pinIds, ids => pinnedApps(ids ? ids.split(' ') : []))

/** Pin or unpin a tile. Says what happened, so the screen can say "the bar is full". */
export function toggleAppPin(id: AppId): 'pinned' | 'unpinned' | 'full' {
  const workspace = $activeId.get()
  const all = $preferences.get().pinnedApps
  const change = togglePin(pinsFor(all, workspace), id)

  if (change.result !== 'full') {
    setPreference('pinnedApps', { ...all, [workspace]: change.pins })
  }

  return change.result
}

export type { AppTile }

/** Open what a tile opens: a screen over the tabs, pushed so its back button returns. */
export function openApp(app: Pick<AppTile, 'opens'>): void {
  router.push(app.opens.path as Href)
}
