import { type ReactNode, useEffect, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

/** Long enough to follow, short enough that the chat never waits on it. */
const FOLD_MS = 220

/**
 * A line that comes and goes under the newest message, such as the sign that
 * the agent works. It grows and shrinks to its height instead of appearing and
 * vanishing at once: at the end of each turn the whole transcript jumped down
 * by the height of the line.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  // The children stay drawn while the line shrinks, then leave.
  const [drawn, setDrawn] = useState(open)
  const progress = useSharedValue(0)
  const height = useSharedValue(-1)

  if (open && !drawn) {
    setDrawn(true)
  }

  useEffect(() => {
    // Reanimated skips the timing when the system asks for reduced motion.
    progress.value = withTiming(open ? 1 : 0, { duration: FOLD_MS })

    if (open) {
      return
    }

    const timer = setTimeout(() => setDrawn(false), FOLD_MS + 40)

    return () => clearTimeout(timer)
  }, [open, progress])

  const onLayout = (event: LayoutChangeEvent) => {
    height.value = event.nativeEvent.layout.height
  }

  // Until the line is measured it takes its own height: nothing to fold yet.
  const style = useAnimatedStyle(() => (height.value < 0 ? { opacity: progress.value } : { height: height.value * progress.value, opacity: progress.value }))

  if (!drawn) {
    return null
  }

  return (
    <Animated.View style={[styles.fold, style]}>
      <View onLayout={onLayout} style={styles.measure}>
        {children}
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  fold: { overflow: 'hidden' },
  // Laid out in full out of the flow, so its height is known while the fold is shut.
  measure: { position: 'absolute', left: 0, right: 0, top: 0 }
})
