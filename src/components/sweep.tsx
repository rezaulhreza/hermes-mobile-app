import { useEffect, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'

import { type Palette, space } from '@/theme/tokens'

/** A thin bar with a lime light that runs across it: work in flight. Under reduce motion the bar is lit and still. */
export function Sweep({ t }: { t: Palette }) {
  const reduce = useReducedMotion()
  const run = useSharedValue(0)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    if (!reduce) {
      run.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.bezier(0.45, 0, 0.55, 1) }), -1, false)
    }
  }, [reduce, run])

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -width * 0.4 + run.value * width * 1.4 }] }))

  return (
    <View accessibilityElementsHidden onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={[styles.track, { backgroundColor: t.soft }]}>
      <Animated.View style={[styles.light, { backgroundColor: t.accentFill }, reduce ? styles.still : style]} />
    </View>
  )
}

const styles = StyleSheet.create({
  track: { height: 4, marginTop: space.xs + 2, borderRadius: 2, overflow: 'hidden' },
  light: { width: '40%', height: 4, borderRadius: 2 },
  still: { width: '100%', opacity: 0.6 }
})
