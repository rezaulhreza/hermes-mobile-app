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

// The ground is solid next to the edge, then fades out: as in ChatGPT. At the bottom the last quarter
// is solid, so nothing shows in the strip under the composer or the tab bar. SVG needs the stops in
// rising order, so the bottom edge lists them from clear to solid.
const TOP_STOPS = [
  { offset: '0', opacity: 1 },
  { offset: '0.25', opacity: 0.85 },
  { offset: '1', opacity: 0 }
]
const BOTTOM_STOPS = [
  { offset: '0', opacity: 0 },
  { offset: '0.5', opacity: 0.85 },
  { offset: '0.75', opacity: 1 },
  { offset: '1', opacity: 1 }
]

export const ScrollFade = memo(function ScrollFade({ edge, height, colour }: { edge: 'top' | 'bottom'; height: number; colour?: string }) {
  const t = useTheme()
  const ground = colour ?? t.bg
  const id = `fade-${edge}`
  const stops = edge === 'top' ? TOP_STOPS : BOTTOM_STOPS

  return (
    <View pointerEvents="none" style={[styles.fade, edge === 'top' ? styles.top : styles.bottom, { height }]}>
      {/* react-native-svg keeps the size of its first draw when the view grows: a new height draws a new SVG. */}
      <Svg height={height} key={height} width="100%">
        <Defs>
          <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            {stops.map(stop => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={ground} stopOpacity={stop.opacity} />
            ))}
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
