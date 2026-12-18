/**
 * ScrollFade: the soft fade at the top or the bottom of a screen that content
 * scrolls under, so text does not cut hard against a glass bar.
 *
 *   <ScrollFade edge="top" height={insets.top + 56} />
 *   <ScrollFade edge="bottom" height={140} />
 *
 * It lies over the content (absolute, no touches) and goes from the ground
 * colour at the edge to clear. Put it after the list, before the glass bar.
 * A gradient only: no blur, so it costs nothing while the list scrolls.
 */

import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { useTheme } from '@/theme/use-theme'

export const ScrollFade = memo(function ScrollFade({ edge, height, colour }: { edge: 'top' | 'bottom'; height: number; colour?: string }) {
  const t = useTheme()
  const ground = colour ?? t.bg
  const id = `fade-${edge}`
  // The ground stays solid for the first quarter, then fades out: as in ChatGPT.
  const stops = edge === 'top' ? { solid: '0', mid: '0.25', clear: '1' } : { solid: '1', mid: '0.75', clear: '0' }

  return (
    <View pointerEvents="none" style={[styles.fade, edge === 'top' ? styles.top : styles.bottom, { height }]}>
      <Svg height="100%" width="100%">
        <Defs>
          <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <Stop offset={stops.solid} stopColor={ground} stopOpacity={1} />
            <Stop offset={stops.mid} stopColor={ground} stopOpacity={0.85} />
            <Stop offset={stops.clear} stopColor={ground} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${id})`} height="100%" width="100%" />
      </Svg>
    </View>
  )
})

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0 },
  top: { top: 0 },
  bottom: { bottom: 0 }
})
