/**
 * Choices of the user that belong to this phone, not to a workspace: which
 * speech engine a call uses, and whether this phone listens for the wake word.
 */

import * as SecureStore from 'expo-secure-store'
import { atom } from 'nanostores'
import { Appearance } from 'react-native'

import { type HomeView, homeViewOf } from '@/core/home'

import type { EngineName } from './voice-engine'

export interface Preferences {
  /** `auto` takes the first engine the host can run. */
  engine: EngineName | 'auto'
  /** This phone listens for the wake word while the app is open. */
  wake: boolean
  /** The folders the Workspace tab opened last, the newest first. */
  roots: string[]
  /** Light, dark, or what the system says. */
  appearance: AppearanceChoice
  /** A call plays through the loudspeaker. False: the earpiece, as a phone call. */
  speaker: boolean
  /** A call shows the words of both sides under the face. */
  captions: boolean
  /** The Kanban boards pinned on this phone, by workspace id: they come first in the list of boards. */
  pinnedBoards: Record<string, string[]>
  /** The agents open on the Agents home, by workspace id. A workspace with nothing saved opens its first agent. */
  openBots: Record<string, string[]>
  /** The view options of the Agents home, by workspace id. A workspace with nothing saved has the defaults. */
  homeView: Record<string, HomeView>
  /** The Apps tiles pinned to the tab bar, by workspace id. */
  pinnedApps: Record<string, string[]>
}

export type AppearanceChoice = 'system' | 'light' | 'dark'

/** Make the whole app, its sheets and its keyboard light or dark. `system` gives the choice back to the phone. */
function applyAppearance(choice: AppearanceChoice): void {
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice)
}

const STORAGE_KEY = 'hermes.preferences'
const DEFAULTS: Preferences = { engine: 'auto', wake: false, roots: [], appearance: 'system', speaker: true, captions: true, pinnedBoards: {}, openBots: {}, homeView: {}, pinnedApps: {} }
const ENGINES: readonly string[] = ['auto', 'deepgram', 'relay', 'gpt-live']

export const $preferences = atom<Preferences>(DEFAULTS)

export async function loadPreferences(): Promise<void> {
  try {
    const stored = JSON.parse((await SecureStore.getItemAsync(STORAGE_KEY)) ?? '{}') as Partial<Preferences>

    $preferences.set({
      engine: ENGINES.includes(String(stored.engine)) ? (stored.engine as Preferences['engine']) : DEFAULTS.engine,
      wake: stored.wake === true,
      roots: Array.isArray(stored.roots) ? stored.roots.filter((root): root is string => typeof root === 'string') : [],
      appearance: stored.appearance === 'light' || stored.appearance === 'dark' ? stored.appearance : 'system',
      speaker: stored.speaker !== false,
      captions: stored.captions !== false,
      pinnedBoards: listsOf(stored.pinnedBoards),
      openBots: listsOf(stored.openBots),
      homeView: Object.fromEntries(Object.entries(stored.homeView && typeof stored.homeView === 'object' ? stored.homeView : {}).map(([workspace, view]) => [workspace, homeViewOf(view)])),
      pinnedApps: listsOf(stored.pinnedApps)
    })
    applyAppearance($preferences.get().appearance)
  } catch {
    // Unreadable text is the same as no choice.
  }
}

/** A saved map of lists of names, by workspace id. */
function listsOf(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object') {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([workspace, names]) => [workspace, Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : []])
  )
}

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
  $preferences.set({ ...$preferences.get(), [key]: value })

  if (key === 'appearance') {
    applyAppearance(value as AppearanceChoice)
  }

  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify($preferences.get())).catch(() => undefined)
}
