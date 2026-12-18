import { useStore } from '@nanostores/react'
import { Redirect, router, Tabs } from 'expo-router'
import { type ComponentProps, memo, useCallback, useMemo } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppGlyph } from '@/components/app-icon'
import { GLASS_BAR_HEIGHT, GlassBar, GlassBarItem, GlassButton, ScrollFade } from '@/components/glass'
import type { IconName } from '@/components/ui'
import type { AppTile } from '@/core/apps'
import { listPaneWidth } from '@/core/layout'
import { $pinnedApps, openApp } from '@/store/apps'
import { useWide } from '@/store/pane'
import { $workspaces, $workspacesLoaded } from '@/store/workspaces'
import { space } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

/** The tabs of the bar. Workspace and Settings are tabs too, opened from Apps; they show in the bar only when pinned. */
const TABS: readonly { name: string; label: string; icon: IconName }[] = [
  { name: 'index', label: 'Agents', icon: 'message-circle' },
  { name: 'routines', label: 'Routines', icon: 'clock' },
  { name: 'apps', label: 'Apps', icon: 'grid' }
]

const HIDDEN_TABS = ['workspace', 'settings'] as const

export default function TabsLayout() {
  const loaded = useStore($workspacesLoaded)
  const hasWorkspace = useStore($workspaces).workspaces.length > 0

  if (!loaded) {
    return null
  }

  if (!hasWorkspace) {
    return <Redirect href="/sign-in" />
  }

  return (
    <Tabs screenOptions={{ headerShown: false, animation: 'none', lazy: true }} tabBar={renderTabBar}>
      {TABS.map(tab => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
      {HIDDEN_TABS.map(name => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  )
}

const renderTabBar = (props: TabBarProps) => <FloatingTabBar state={props.state} navigation={props.navigation} />

const openSearch = () => router.push('/search')

/**
 * The bar floats above the page, so content scrolls behind it: an icon-only
 * glass bar of the tabs and the pinned tiles, and a round search button
 * beside it. A soft fade under both keeps the last row readable.
 */
const FloatingTabBar = memo(function FloatingTabBar({ state, navigation }: Pick<TabBarProps, 'state' | 'navigation'>) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const pinned = useStore($pinnedApps)
  const current = state.routes[state.index]?.name
  // On a wide screen the Agents tab has a chat open on the right: the bar stays under the list.
  const beside = useWide() && current === 'index'
  const bottom = Math.max(insets.bottom, space.md)

  const go = useCallback(
    (name: string) => {
      const route = state.routes.find(item => item.name === name)

      if (!route) {
        return
      }

      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })

      if (current !== name && !event.defaultPrevented) {
        navigation.navigate(name)
      }
    },
    [current, navigation, state.routes]
  )

  // A tab out of the bar (Workspace, Settings) was opened from Apps: Apps stays lit, unless the tab is pinned.
  const lit = useMemo(() => {
    const pinnedTab = pinned.find(app => 'tab' in app.opens && app.opens.tab === current)

    return pinnedTab ? pinnedTab.id : (HIDDEN_TABS as readonly string[]).includes(current ?? '') ? 'apps' : current
  }, [current, pinned])

  return (
    <>
      <ScrollFade edge="bottom" height={bottom + GLASS_BAR_HEIGHT + 40} />
      <View
        pointerEvents="box-none"
        style={[styles.wrap, { paddingBottom: bottom }, beside && { justifyContent: 'flex-start', paddingLeft: Math.max(insets.left, space.md), width: listPaneWidth(width) }]}
      >
        <GlassBar>
          {TABS.map(tab => (
            <TabItem icon={tab.icon} key={tab.name} label={tab.label} name={tab.name} onGo={go} selected={lit === tab.name} />
          ))}
          {pinned.map(app => (
            <PinnedItem app={app} key={app.id} selected={lit === app.id} />
          ))}
        </GlassBar>
        <GlassButton icon="search" label="Search" onPress={openSearch} size={GLASS_BAR_HEIGHT} />
      </View>
    </>
  )
})

const TabItem = memo(function TabItem({ name, label, icon, selected, onGo }: { name: string; label: string; icon: IconName; selected: boolean; onGo: (name: string) => void }) {
  const onPress = useCallback(() => onGo(name), [name, onGo])

  return <GlassBarItem icon={icon} label={label} onPress={onPress} selected={selected} />
})

/** A pinned tile in the bar. It opens what the tile opens. */
const PinnedItem = memo(function PinnedItem({ app, selected }: { app: AppTile; selected: boolean }) {
  const t = useTheme()
  const onPress = useCallback(() => openApp(app), [app])

  return (
    <GlassBarItem label={app.title} onPress={onPress} selected={selected}>
      <AppGlyph colour={selected ? t.accent : t.muted} icon={app.icon} size={21} />
    </GlassBarItem>
  )
})

/**
 * Space a scrolling screen must leave at its end so the last row clears the
 * bar. On a phone with a home indicator the bar is 54 points high and 34
 * points above the edge: its top is at 88, and the last row stays 32 points
 * clear of it.
 */
export const TAB_BAR_CLEARANCE = 120

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.md, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.sm }
})
