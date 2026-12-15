import { Feather } from '@expo/vector-icons'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { type Palette, space, TOUCH } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

/** The size of the face of a bot header. The thread line starts under its middle. */
export const HEAD_FACE = 38
const LINE_X = HEAD_FACE / 2 - 1
/** The left edge of a chat under a bot: right of the thread line. */
export const THREAD_INSET = LINE_X + 2 + 25

// One spring for the fold, the chevron and the rows: quick, with no bounce in the height.
const FOLD = { damping: 26, stiffness: 260, mass: 0.9 }

/** How far a group is open, 0 to 1, for the rows inside it. */
const FoldProgress = createContext<SharedValue<number> | null>(null)

/** A bot that folds its chats open and shut: the header, then the chats on a thread line. */
export function BotThread({
  open,
  live,
  head,
  children
}: {
  open: boolean
  /** The bot works now: a lime pulse runs down its thread line. */
  live: boolean
  head: (progress: SharedValue<number>) => ReactNode
  children: ReactNode
}) {
  const t = useTheme()
  const progress = useSharedValue(open ? 1 : 0)
  const height = useSharedValue(0)
  const [measured, setMeasured] = useState(false)
  // The chats stay drawn while the fold closes, then leave: a shut bot costs no rows.
  const [gone, setGone] = useState(!open)
  const [wasOpen, setWasOpen] = useState(open)

  if (open !== wasOpen) {
    setWasOpen(open)
    setGone(false)
  }

  useEffect(() => {
    progress.value = withSpring(open ? 1 : 0, FOLD)

    if (open) {
      return
    }

    const timer = setTimeout(() => setGone(true), 450)

    return () => clearTimeout(timer)
  }, [open, progress])

  const drawn = open || !gone

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height

    // The first height is taken as it is. A later one ("Show more", a chat that ends) grows to its place.
    height.value = measured ? withTiming(next, { duration: 260, easing: Easing.out(Easing.cubic) }) : next
    setMeasured(true)
  }

  const fold = useAnimatedStyle(() => ({ height: height.value * progress.value }))

  return (
    <View style={[styles.section, { borderTopColor: t.line }]}>
      {head(progress)}
      {drawn ? (
        // The chats are laid out in full out of the flow, and the fold shows as much of them as it is open.
        <Animated.View style={[styles.fold, fold]}>
          <View onLayout={onLayout} style={styles.measure}>
            <View style={[styles.thread, { borderLeftColor: live ? 'rgba(198,244,50,0.45)' : t.line }]}>
              {live ? <Pulse height={height} /> : null}
              <FoldProgress.Provider value={progress}>{children}</FoldProgress.Provider>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  )
}

/** A lime light that runs down the thread line of a bot at work. None under reduce motion. */
function Pulse({ height }: { height: SharedValue<number> }) {
  const reduce = useReducedMotion()
  const run = useSharedValue(0)

  useEffect(() => {
    if (!reduce) {
      run.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.bezier(0.45, 0, 0.55, 1) }), -1, false)
    }
  }, [reduce, run])

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(run.value, [0, 0.2, 0.8, 1], [0, 1, 1, 0]),
    transform: [{ translateY: -40 + run.value * (height.value + 40) }]
  }))

  if (reduce) {
    return null
  }

  return (
    <Animated.View pointerEvents="none" style={[styles.pulse, style]}>
      <Svg height={40} width={4}>
        <Defs>
          <LinearGradient id="pulse" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#c6f432" stopOpacity={0} />
            <Stop offset="0.5" stopColor="#c6f432" stopOpacity={1} />
            <Stop offset="1" stopColor="#c6f432" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#pulse)" height={40} rx={2} width={4} />
      </Svg>
    </Animated.View>
  )
}

/**
 * The motion of one row in an opening group: it fades in and drops into
 * place a moment after the row above it. Outside a group it does nothing.
 */
export function FoldRow({ index, children }: { index: number; children: ReactNode }) {
  const progress = useContext(FoldProgress)
  const start = Math.min(index, 8) * 0.07
  const style = useAnimatedStyle(() => {
    if (!progress) {
      return {}
    }

    const shown = interpolate(progress.value, [start, start + 0.55], [0, 1], 'clamp')

    return { opacity: shown, transform: [{ translateY: (1 - shown) * -8 }] }
  })

  return <Animated.View style={style}>{children}</Animated.View>
}

/** The chevron of a header: it turns as the group opens. */
export function Chevron({ progress, colour }: { progress: SharedValue<number>; colour: string }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }))

  return (
    <Animated.View style={style}>
      <Feather color={colour} name="chevron-down" size={18} />
    </Animated.View>
  )
}

/** The count of unread chats on a header. It pops in when it first shows. */
export function UnreadCount({ count, t }: { count: number; t: Palette }) {
  const scale = useSharedValue(0.4)

  useEffect(() => {
    scale.value = withDelay(80, withSpring(1, { damping: 9, stiffness: 320 }))
  }, [scale])

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))

  return (
    <Animated.View accessibilityLabel={`${count} unread`} style={[styles.count, { backgroundColor: t.accentFill }, style]}>
      <Text style={[styles.countText, { color: t.onAccent }]}>{count}</Text>
    </Animated.View>
  )
}

/** The round button at the end of a header: a new chat with that bot. */
export function HeadButton({ label, icon, onPress, disabled }: { label: string; icon: 'plus'; onPress: () => void; disabled?: boolean }) {
  const t = useTheme()

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.headButton, (pressed || disabled) && { opacity: 0.45 }]}
    >
      <Feather color={t.muted} name={icon} size={18} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: space.lg },
  fold: { overflow: 'hidden' },
  measure: { position: 'absolute', left: 0, right: 0, top: 0 },
  thread: { marginLeft: LINE_X, marginTop: -6, paddingLeft: THREAD_INSET - LINE_X - 2, paddingTop: 8, paddingBottom: space.md, borderLeftWidth: 2 },
  pulse: { position: 'absolute', left: -3, top: 0, width: 4, height: 40 },
  count: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 12, fontWeight: '700' },
  headButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' }
})
