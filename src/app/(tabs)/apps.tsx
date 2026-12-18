import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { memo, useCallback } from 'react'
import { Alert, FlatList, type ListRenderItem, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppIcon } from '@/components/app-icon'
import { GlassButton } from '@/components/glass'
import { APPS, appById, type AppTile } from '@/core/apps'
import { tap } from '@/native/haptics'
import { $pinnedApps, openApp, toggleAppPin } from '@/store/apps'
import { space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { TAB_BAR_CLEARANCE } from './_layout'

/** The Apps tab: every screen that is not a tab, as a grid of tiles. Hold a tile to pin it to the tab bar. */
export default function Apps() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const pinned = useStore($pinnedApps)

  const renderItem = useCallback<ListRenderItem<AppTile>>(({ item }) => <Tile app={item} pinned={pinned.includes(item)} />, [pinned])

  return (
    <View style={[styles.fill, { backgroundColor: t.bg }]}>
      <FlatList
        columnWrapperStyle={styles.columns}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.sm, paddingBottom: TAB_BAR_CLEARANCE }]}
        data={APPS}
        keyExtractor={keyOf}
        ListFooterComponent={<Text style={[styles.hint, { color: t.muted }]}>Hold a tile to pin it to the tab bar</Text>}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[type.title, { color: t.ink }]}>
              Apps
            </Text>
            <GlassButton icon="settings" label="Settings" onPress={openSettings} />
          </View>
        }
        numColumns={2}
        renderItem={renderItem}
      />
    </View>
  )
}

const keyOf = (app: AppTile) => app.id

const openSettings = () => openApp(appById('settings')!)

function pin(app: AppTile) {
  const result = toggleAppPin(app.id)

  if (result === 'full') {
    Alert.alert('The tab bar is full', 'Hold a pinned tile to unpin it first.')

    return
  }

  tap()
}

const Tile = memo(function Tile({ app, pinned }: { app: AppTile; pinned: boolean }) {
  const t = useTheme()

  return (
    <Pressable
      accessibilityHint={pinned ? 'Hold to unpin it from the tab bar' : 'Hold to pin it to the tab bar'}
      accessibilityLabel={`${app.title}. ${app.subtitle}${pinned ? '. Pinned' : ''}`}
      accessibilityRole="button"
      delayLongPress={350}
      onLongPress={() => pin(app)}
      onPress={() => openApp(app)}
      style={({ pressed }) => [styles.tile, { backgroundColor: t.paper, borderColor: t.line }, pressed && styles.pressed]}
    >
      <View>
        <Text numberOfLines={1} style={[styles.title, { color: t.ink }]}>
          {app.title}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: t.muted }]}>
          {app.subtitle}
        </Text>
      </View>
      <AppIcon colour={app.colour} icon={app.icon} />
      {pinned ? <Feather color={t.muted} name="map-pin" size={14} style={styles.pin} /> : null}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: space.lg, gap: 10, maxWidth: 760, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: space.sm },
  columns: { gap: 10 },
  tile: { flex: 1, minHeight: 104, padding: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'space-between' },
  title: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 12, paddingTop: 2 },
  pin: { position: 'absolute', top: 14, right: 14 },
  hint: { textAlign: 'center', fontSize: 12, paddingTop: space.sm },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] }
})
