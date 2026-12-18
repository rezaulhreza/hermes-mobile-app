/**
 * ScreenGlass: the background of every screen of the root stack.
 *
 *   <Stack screenLayout={({ children }) => <ScreenGlass>{children}</ScreenGlass>} />
 *
 * While a screen slides in or out (a push, a pop, the back swipe), the screen
 * under it shows through as frosted glass. At rest the screen is solid. A
 * screen's own root must have no background for this to show.
 *
 * The motion follows the native transition progress of react-native-screens on
 * the native driver: no JavaScript runs during the move. The blur stays
 * mounted, covered at rest, so a move does not wait for a view to mount.
 * Under "Reduce transparency", on Android, or in a build without the blur, the
 * screen is solid.
 */

import { type ReactNode, useMemo } from 'react'
import { Animated, StyleSheet, useColorScheme, View } from 'react-native'
import { useTransitionProgress } from 'react-native-screens'

import { seesThroughOnMove, TRANSITION_COVER } from '@/core/glass'
import { useTheme } from '@/theme/use-theme'

import { BlurView, useGlassMode } from './glass-view'

export function ScreenGlass({ children }: { children: ReactNode }) {
  const t = useTheme()
  const dark = useColorScheme() === 'dark'
  const mode = useGlassMode()
  const { progress } = useTransitionProgress()
  const cover = useMemo(() => progress.interpolate(TRANSITION_COVER), [progress])

  if (!BlurView || !seesThroughOnMove(mode, true)) {
    return <View style={[styles.fill, { backgroundColor: t.bg }]}>{children}</View>
  }

  return (
    <View style={styles.fill}>
      <BlurView intensity={60} style={StyleSheet.absoluteFill} tint={dark ? 'systemMaterialDark' : 'systemMaterialLight'} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: cover }]} />
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 }
})
