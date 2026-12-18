/**
 * GlassSheet: every sheet of the app. A glass panel that slides in from an
 * edge over a dimmed screen, with a grabber to drag it between its heights or
 * away.
 *
 *   <GlassSheet visible={open} onClose={() => setOpen(false)} detent="half">
 *     <Body />
 *   </GlassSheet>
 *
 * Props:
 * - `visible` (default true): a sheet that is only mounted while open can leave it out.
 * - `onClose`: the user asked to close (the dim, the grabber, Android back, `useSheetClose`).
 *   It is called when the sheet has left the screen.
 * - `onDismiss`: the sheet is gone from the screen, by any way.
 * - `detent`: `full` (default), `half` (a drag up takes it to full) or `fit` (its content's height).
 * - `edge`: `bottom` (default) or `top` (the panel drops from the top and covers the status bar).
 * - `label`: what the dim says to a screen reader.
 *
 * A control inside that closes the sheet calls `useSheetClose()` (or is a
 * `SheetCloseButton`), so the sheet slides away before `onClose`. A parent that sets `visible` to false gets the
 * same motion. A parent that unmounts the sheet removes it at once.
 *
 * Why not a native page sheet: its content is drawn on an opaque system
 * background, and its detents need an app-wide experimental flag of
 * react-native-screens. This is a transparent modal, so the glass sees the
 * screen behind it.
 */

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { KeyboardRoom } from '@/components/keyboard'
import { IconButton } from '@/components/ui'
import { resistDrag, settleSheet, type SheetDetent, type SheetEdge, sheetSize } from '@/core/sheet'
import { useTheme } from '@/theme/use-theme'

import { GlassView } from './glass-view'

const SPRING = { damping: 32, stiffness: 300, mass: 1 }
const LEAVE_MS = 240
/** The panel's round corners. The glass runs past the screen edge, so the corners there are not seen. */
const CORNER = 34
const BLEED = 60
const GRABBER_ZONE = 22

const CloseContext = createContext<() => void>(() => undefined)

/** Closes the sheet this control is in: it slides away, then the sheet's `onClose` runs. */
export function useSheetClose(): () => void {
  return useContext(CloseContext)
}

/** The round "x" in the head of a sheet. It slides the sheet away. */
export function SheetCloseButton({ label = 'Close' }: { label?: string }) {
  return <IconButton icon="x" label={label} onPress={useSheetClose()} />
}

export interface GlassSheetProps {
  visible?: boolean
  onClose: () => void
  onDismiss?: () => void
  detent?: SheetDetent
  edge?: SheetEdge
  label?: string
  children: ReactNode
}

export function GlassSheet({ visible = true, onClose, onDismiss, detent = 'full', edge = 'bottom', label = 'Close', children }: GlassSheetProps) {
  // The modal stays up while the panel slides away, then leaves.
  const [mounted, setMounted] = useState(visible)
  const [wasVisible, setWasVisible] = useState(visible)

  if (visible !== wasVisible) {
    setWasVisible(visible)

    if (visible) {
      setMounted(true)
    }
  }

  if (!mounted) {
    return null
  }

  return (
    <Sheet detent={detent} edge={edge} label={label} onClose={onClose} onGone={() => (setMounted(false), onDismiss?.())} visible={visible}>
      {children}
    </Sheet>
  )
}

function Sheet({ visible, onClose, onGone, detent, edge, label, children }: Required<Omit<GlassSheetProps, 'onDismiss'>> & { onGone: () => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const { height: window } = useWindowDimensions()
  const reduce = useReducedMotion()
  const [content, setContent] = useState<number | undefined>(undefined)
  const size = sheetSize({ detent, window, topInset: insets.top, content, edge })
  // A `fit` sheet may grow after it opened (a form in place of a list): it is held only by the full height.
  const full = sheetSize({ detent: 'full', window, topInset: insets.top, edge }).height
  const closed = size.height + BLEED
  const top = edge === 'top'

  // The offset from the open place towards the edge. It starts off the screen.
  const offset = useSharedValue(window + BLEED)
  const start = useSharedValue(0)
  const opened = useSharedValue(false)
  const leaving = useSharedValue(false)

  /** Slides the panel away, then tells the parent. `asked`: the user closed it, so `onClose` runs too. */
  const leave = (asked: boolean) => {
    if (leaving.get()) {
      return
    }

    leaving.set(true)
    const done = () => {
      onGone()

      if (asked) {
        onClose()
      }
    }

    offset.set(
      withTiming(closed, { duration: reduce ? 0 : LEAVE_MS, easing: Easing.in(Easing.cubic) }, finished => {
        if (finished) {
          scheduleOnRN(done)
        }
      })
    )
  }

  const close = () => leave(true)

  // A parent that hides the sheet gets the same motion out.
  const hidden = !visible

  useEffect(() => {
    if (hidden) {
      leave(false)
    }
    // Only a change of `visible` starts the motion; `leave` is new on each draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden])

  // The panel opens once it has its height: a `fit` sheet knows it only after its first layout.
  const onLayout = (height: number) => {
    if (detent === 'fit' && height !== content) {
      setContent(height)
    }

    if (!opened.get()) {
      opened.set(true)
      offset.set(reduce ? (size.stops[0] ?? 0) : withSpring(size.stops[0] ?? 0, SPRING))
    }
  }

  const sign = top ? -1 : 1
  const drag = Gesture.Pan()
    .onBegin(() => {
      start.set(offset.get())
    })
    .onUpdate(event => {
      offset.set(resistDrag(start.get() + sign * event.translationY))
    })
    .onEnd(event => {
      const to = settleSheet({ stops: size.stops, closed, at: offset.get(), velocity: sign * event.velocityY })

      if (to === 'close') {
        scheduleOnRN(close)
      } else {
        offset.set(withSpring(to, { ...SPRING, velocity: sign * event.velocityY }))
      }
    })

  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: sign * offset.get() }] }))
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(offset.get(), [size.stops[0] ?? 0, closed], [1, 0], 'clamp') }))

  const grabber = (
    <GestureDetector gesture={drag}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.grabberZone}>
        <View style={[styles.grabber, { backgroundColor: t.line }]} />
      </View>
    </GestureDetector>
  )


  const Frame = detent === 'fit' ? KeyboardRoom : View

  return (
    <Modal animationType="none" onRequestClose={close} statusBarTranslucent transparent visible>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
          <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={close} style={styles.fill} />
        </Animated.View>
        {/* A `fit` sheet rises with the keyboard; a full or half sheet makes room inside, around its field. */}
        <Frame pointerEvents="box-none" style={[styles.fill, top ? styles.atTop : styles.atBottom]}>
          <Animated.View
            accessibilityViewIsModal
            onLayout={event => onLayout(event.nativeEvent.layout.height)}
            style={[detent === 'fit' ? { maxHeight: full } : { height: size.height }, top && { paddingTop: insets.top }, panel]}
          >
            <GlassView style={[styles.glass, top ? { top: -BLEED } : { bottom: -BLEED }]} />
            {top ? null : grabber}
            <CloseContext.Provider value={close}>
              <View style={detent === 'fit' ? styles.fitBody : styles.fill}>{children}</View>
            </CloseContext.Provider>
            {top ? grabber : null}
          </Animated.View>
        </Frame>
      </GestureHandlerRootView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fitBody: { flexShrink: 1 },
  dim: { backgroundColor: 'rgba(0, 0, 0, 0.32)' },
  atBottom: { justifyContent: 'flex-end' },
  atTop: { justifyContent: 'flex-start' },
  glass: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: CORNER },
  grabberZone: { height: GRABBER_ZONE, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 38, height: 5, borderRadius: 3 }
})
