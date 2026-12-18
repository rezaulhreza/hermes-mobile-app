/**
 * The tiles of the Apps tab, and the tiles a person pinned to the tab bar.
 * A tile opens a tab that is not in the bar (Workspace, Settings) or a screen.
 */

export type AppId = 'workspace' | 'bots' | 'kanban' | 'terminal' | 'vault' | 'connectors' | 'providers' | 'ops' | 'voice' | 'settings'

/** `feather` names come from the line icons; `mci` from Material Community, for a sign the line set has not. */
export interface AppIcon {
  set: 'feather' | 'mci'
  name: string
}

export interface AppTile {
  id: AppId
  title: string
  subtitle: string
  icon: AppIcon
  /** The colour of its icon. Its square is the same colour, mostly clear. */
  colour: string
  /** A tab of the tab group, or a path of a screen. */
  opens: { tab: 'workspace' | 'settings' } | { path: string }
}

export const APPS: readonly AppTile[] = [
  { id: 'workspace', title: 'Workspace', subtitle: 'Files on the host', icon: { set: 'feather', name: 'folder' }, colour: '#0a84ff', opens: { tab: 'workspace' } },
  { id: 'bots', title: 'Agents', subtitle: 'Profiles and looks', icon: { set: 'mci', name: 'robot-outline' }, colour: '#bf5af2', opens: { path: '/bots' } },
  { id: 'kanban', title: 'Kanban', subtitle: 'Tasks for agents', icon: { set: 'feather', name: 'columns' }, colour: '#ff9f0a', opens: { path: '/kanban' } },
  { id: 'terminal', title: 'Terminal', subtitle: 'A shell on the host', icon: { set: 'feather', name: 'terminal' }, colour: '#30d158', opens: { path: '/terminal' } },
  { id: 'vault', title: 'Vault', subtitle: 'Secrets and keys', icon: { set: 'feather', name: 'lock' }, colour: '#ffd60a', opens: { path: '/vault' } },
  { id: 'connectors', title: 'Connectors', subtitle: 'Apps and services', icon: { set: 'mci', name: 'power-plug-outline' }, colour: '#64d2ff', opens: { path: '/connectors' } },
  { id: 'providers', title: 'Providers', subtitle: 'Models', icon: { set: 'mci', name: 'creation-outline' }, colour: '#5e5ce6', opens: { path: '/providers' } },
  { id: 'ops', title: 'Ops', subtitle: 'Health of the host', icon: { set: 'feather', name: 'activity' }, colour: '#ff453a', opens: { path: '/ops' } },
  { id: 'voice', title: 'Voice', subtitle: 'Live voice', icon: { set: 'mci', name: 'waveform' }, colour: '#ff375f', opens: { path: '/voice' } },
  { id: 'settings', title: 'Settings', subtitle: 'App and account', icon: { set: 'feather', name: 'settings' }, colour: '#8e8e93', opens: { tab: 'settings' } }
]

const BY_ID = new Map(APPS.map(app => [app.id, app]))

export function appById(id: string): AppTile | undefined {
  return BY_ID.get(id as AppId)
}

/** The bar holds Agents, Routines and Apps; more than two pins make its targets too small. */
export const MAX_PINS = 2

/** The saved pins of one workspace. Nothing is pinned until the user holds a tile. */
export function pinsFor(saved: Readonly<Record<string, readonly string[]>> | undefined, workspace: string): string[] {
  return [...(saved?.[workspace] ?? [])]
}

/** The pinned tiles, in the order pinned. A saved id of a tile that no longer exists is left out. */
export function pinnedApps(pins: readonly string[]): AppTile[] {
  return [...new Set(pins)].flatMap(id => BY_ID.get(id as AppId) ?? []).slice(0, MAX_PINS)
}

export type PinChange = { pins: string[]; result: 'pinned' | 'unpinned' } | { pins: string[]; result: 'full' }

/** Pin a tile, or unpin it when it is pinned. A full bar changes nothing. */
export function togglePin(pins: readonly string[], id: AppId): PinChange {
  const current = pinnedApps(pins).map(app => app.id as string)

  if (current.includes(id)) {
    return { pins: current.filter(pin => pin !== id), result: 'unpinned' }
  }

  if (current.length >= MAX_PINS) {
    return { pins: current, result: 'full' }
  }

  return { pins: [...current, id], result: 'pinned' }
}
