/** The icon of an Apps tile in its coloured square: `<AppIcon app={tile} size={36} />`. */

import { Feather, MaterialCommunityIcons } from '@expo/vector-icons'
import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import type { AppIcon as Icon } from '@/core/apps'
import { fade } from '@/theme/tokens'

export const AppGlyph = memo(function AppGlyph({ icon, colour, size }: { icon: Icon; colour: string; size: number }) {
  return icon.set === 'feather' ? (
    <Feather color={colour} name={icon.name as never} size={size} />
  ) : (
    <MaterialCommunityIcons color={colour} name={icon.name as never} size={size} />
  )
})

export const AppIcon = memo(function AppIcon({ icon, colour, size = 36 }: { icon: Icon; colour: string; size?: number }) {
  return (
    <View style={[styles.square, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: fade(colour, 0.18) }]}>
      <AppGlyph colour={colour} icon={icon} size={Math.round(size * 0.55)} />
    </View>
  )
})

const styles = StyleSheet.create({
  square: { alignItems: 'center', justifyContent: 'center' }
})
