/**
 * The small marks of the Agents screens. Grey thinking dots: an agent works
 * or replies. An orange "!": a chat needs you. A blue dot: unread words.
 * A blue count: how many chats of an agent are unread.
 */

import { Feather } from '@expo/vector-icons'
import { memo, useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated'

import { useTheme } from '@/theme/use-theme'

const DOTS = [0, 1, 2]

/** One dot of the thinking mark. Its fade runs on the UI thread and stops when the dot leaves. */
function Dot({ index, colour, still }: { index: number; colour: string; still: boolean }) {
  const glow = useSharedValue(still ? 1 : 0.35)

  useEffect(() => {
    if (still) {
      glow.value = 1

      return
    }

    glow.value = withDelay(index * 150, withRepeat(withSequence(withTiming(1, { duration: 360 }), withTiming(0.35, { duration: 840 })), -1))

    return () => cancelAnimation(glow)
  }, [glow, index, still])

  const style = useAnimatedStyle(() => ({ opacity: glow.value }))

  return <Animated.View style={[styles.dot, { backgroundColor: colour }, style]} />
}

/** Three grey dots that glow in turn: an agent works or replies. Still under Reduce Motion. */
export const ThinkingDots = memo(function ThinkingDots({ colour }: { colour?: string }) {
  const t = useTheme()
  const still = useReducedMotion()

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.dots}>
      {DOTS.map(index => (
        <Dot colour={colour ?? t.muted} index={index} key={index} still={still} />
      ))}
    </View>
  )
})

/** The orange "!" of a chat or an agent that needs you. */
export const NeedsYouMark = memo(function NeedsYouMark({ size = 18 }: { size?: number }) {
  const t = useTheme()

  return (
    <View accessibilityElementsHidden style={[styles.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.needsYou }]}>
      <Text style={[styles.bang, { color: t.onState, fontSize: size * 0.68, lineHeight: size }]}>!</Text>
    </View>
  )
})

/** The blue dot after the title of an unread chat. */
export const UnreadDot = memo(function UnreadDot() {
  const t = useTheme()

  return <View accessibilityElementsHidden style={[styles.unreadDot, { backgroundColor: t.unread }]} />
})

/** The blue count of unread chats on an agent. */
export const UnreadBadge = memo(function UnreadBadge({ count }: { count: number }) {
  const t = useTheme()

  return (
    <View accessibilityElementsHidden style={[styles.badge, { backgroundColor: t.unread }]}>
      <Text style={[styles.badgeText, { color: t.onState }]}>{count > 99 ? '99+' : count}</Text>
    </View>
  )
})

/** A chevron that points down when shut (it opens downwards) and up when open. */
export const FoldChevron = memo(function FoldChevron({ open, colour }: { open: boolean; colour: string }) {
  return <Feather color={colour} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
})

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 12 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  round: { alignItems: 'center', justifyContent: 'center' },
  bang: { fontWeight: '800', textAlign: 'center' },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, fontWeight: '700' }
})
