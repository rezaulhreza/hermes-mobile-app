/**
 * GlassButton: a round glass button, 48 points, with one icon.
 *
 *   <GlassButton icon="settings" label="Settings" onPress={open} />
 *   <GlassButton icon="arrow-up" label="Send" onPress={send} primary />
 *
 * `label` is for VoiceOver (the button shows the icon only). `primary` is the
 * main action of a place: a solid fill of the primary colour (white in dark,
 * black in light), not glass. `size` changes the diameter. The press shrinks
 * the button on the UI thread.
 */

import { Feather } from '@expo/vector-icons'
import { memo, type ReactNode, useCallback } from 'react'
import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import type { IconName } from '@/components/ui'
import { usePalette } from '@/theme/use-theme'

import { GlassView } from './glass-view'

export interface GlassButtonProps {
  icon?: IconName
  /** In place of `icon`: any small content (a face, a count). */
  children?: ReactNode
  label: string
  onPress?: () => void
  onLongPress?: () => void
  primary?: boolean
  disabled?: boolean
  size?: number
  /** A place that is always dark (the terminal) keeps a dark button in light mode. */
  scheme?: 'light' | 'dark'
  style?: StyleProp<ViewStyle>
}

export const GlassButton = memo(function GlassButton({ icon, children, label, onPress, onLongPress, primary, disabled, size = 48, scheme, style }: GlassButtonProps) {
  const t = usePalette(scheme)
  const scale = useSharedValue(1)
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const onPressIn = useCallback(() => {
    scale.value = withTiming(0.92, { duration: 90 })
  }, [scale])
  const onPressOut = useCallback(() => {
    scale.value = withTiming(1, { duration: 160 })
  }, [scale])
  const shape = { width: size, height: size, borderRadius: size / 2 }
  const content = children ?? (icon ? <Feather color={primary ? t.onAccent : t.ink} name={icon} size={Math.round(size * 0.42)} /> : null)

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={size < 44 ? (44 - size) / 2 : undefined}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[disabled && styles.dim, style]}
    >
      <Animated.View style={[styles.shadow, shape, pressStyle]}>
        {primary ? (
          <Animated.View style={[styles.centre, shape, { backgroundColor: t.accentFill }]}>{content}</Animated.View>
        ) : (
          <GlassView pointerEvents="none" scheme={scheme} style={[styles.centre, shape]}>
            {content}
          </GlassView>
        )}
      </Animated.View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  centre: { alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  dim: { opacity: 0.4 }
})
