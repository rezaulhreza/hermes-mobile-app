/**
 * GlassBar: a floating glass capsule that holds a row of controls (the tab
 * bar, a bar of actions). It does not place itself: the parent positions it.
 *
 *   <GlassBar>
 *     <GlassBarItem icon="message-circle" label="Agents" selected onPress={...} />
 *     <GlassBarItem icon="clock" label="Routines" onPress={...} />
 *   </GlassBar>
 *
 * `GlassBarItem` is an icon-only button, 64 by 44 points (`children` in
 * place of `icon` for another glyph). A selected item has
 * a soft fill behind it and full ink; the others are muted. `onLongPress`
 * is there for an item that has its own menu.
 */

import { Feather } from '@expo/vector-icons'
import { memo, type ReactNode } from 'react'
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'

import type { IconName } from '@/components/ui'
import { fade } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { GlassView } from './glass-view'

export const GLASS_BAR_HEIGHT = 54

export const GlassBar = memo(function GlassBar({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <GlassView style={[styles.bar, style]}>{children}</GlassView>
})

export interface GlassBarItemProps {
  icon?: IconName
  children?: ReactNode
  label: string
  selected?: boolean
  onPress: () => void
  onLongPress?: () => void
  /** A small dot in a state colour (an unread count, a request). */
  badge?: string
}

export const GlassBarItem = memo(function GlassBarItem({ icon, children, label, selected, onPress, onLongPress, badge }: GlassBarItemProps) {
  const t = useTheme()

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onLongPress={onLongPress}
      onPress={onPress}
      style={({ pressed }) => [styles.item, selected && { backgroundColor: fade(t.ink, 0.14) }, pressed && styles.pressed]}
    >
      {children ?? (icon ? <Feather color={selected ? t.accent : t.muted} name={icon} size={21} /> : null)}
      {badge ? <View style={[styles.badge, { backgroundColor: badge, borderColor: t.bg }]} /> : null}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 4, padding: 5, borderRadius: GLASS_BAR_HEIGHT / 2, height: GLASS_BAR_HEIGHT, alignItems: 'center' },
  item: { width: 64, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 7, right: 18, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  pressed: { opacity: 0.6 }
})
