/**
 * GlassPill: a glass capsule that holds a line of content, 48 points high.
 *
 *   <GlassPill label="Chat details" onPress={openDetails}>
 *     <BotFace .../><Text>Title</Text>
 *   </GlassPill>
 *
 *   <SearchPill placeholder="Search" onPress={openSearch} />
 *
 * `GlassPill` lays its children in a row, centred. Without `onPress` it is
 * not a button. `SearchPill` is the search field look (a magnifier and a
 * placeholder) that opens a search screen: it is a button, not a field.
 */

import { Feather } from '@expo/vector-icons'
import { memo, type ReactNode } from 'react'
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native'

import { space } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { GlassView } from './glass-view'

export interface GlassPillProps {
  children: ReactNode
  /** For VoiceOver, when the pill is a button. */
  label?: string
  onPress?: () => void
  height?: number
  style?: StyleProp<ViewStyle>
}

export const GlassPill = memo(function GlassPill({ children, label, onPress, height = 48, style }: GlassPillProps) {
  const body = (
    <GlassView pointerEvents={onPress ? 'none' : undefined} style={[styles.pill, { height, borderRadius: height / 2 }]}>
      {children}
    </GlassView>
  )

  if (!onPress) {
    return <View style={style}>{body}</View>
  }

  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [pressed && styles.pressed, style]}>
      {body}
    </Pressable>
  )
})

export const SearchPill = memo(function SearchPill({ placeholder = 'Search', onPress, style }: { placeholder?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()

  return (
    <GlassPill label={placeholder} onPress={onPress} style={style}>
      <Feather color={t.muted} name="search" size={18} />
      <Text numberOfLines={1} style={[styles.placeholder, { color: t.muted }]}>
        {placeholder}
      </Text>
    </GlassPill>
  )
})

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingHorizontal: space.lg },
  placeholder: { flex: 1, fontSize: 16 },
  pressed: { opacity: 0.7 }
})
