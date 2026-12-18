/**
 * The one way the app makes room for the keyboard. Every screen with a field uses one of these
 * two, or a scroll view with `automaticallyAdjustKeyboardInsets`, and gives no offset of its own.
 *
 * - `KeyboardLift` moves what floats at the bottom of a screen (a composer, a dock) up with the
 *   keyboard. It moves, it does not change size, so a list under it keeps its place.
 * - `KeyboardRoom` makes a screen shorter by the keyboard, for a layout whose parts stack.
 *
 * Both follow the keyboard frame by frame on the UI thread, also while a drag puts it away. Each
 * measures where its own bottom is in the window, so a sheet or a pane that ends above the
 * window's bottom rises only by the part of the keyboard that reaches it.
 *
 * Reanimated marks `useAnimatedKeyboard` as deprecated in favour of react-native-keyboard-controller.
 * It is kept here because it needs no new native build; this file is the only place to change.
 */
import { type ReactNode, useCallback, useRef } from 'react'
import { type StyleProp, useWindowDimensions, type View, type ViewProps, type ViewStyle } from 'react-native'
import Animated, { useAnimatedKeyboard, useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { bottomGap, keyboardLift } from '@/core/keyboard'
import { space } from '@/theme/tokens'

type Props = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  /** Room at the bottom of the view that the keyboard may cover, from `useBottomGap`. */
  reserve?: number
  pointerEvents?: ViewProps['pointerEvents']
}

/** How far the keyboard reaches into a view, and the layout handler that tells where the view ends. */
function useLift(reserve: number, moves: boolean) {
  const keyboard = useAnimatedKeyboard()
  const below = useSharedValue(0)
  const lift = useDerivedValue(() => keyboardLift(keyboard.height.value, below.value, reserve), [reserve])
  const ref = useRef<View>(null)
  const { height: windowHeight } = useWindowDimensions()

  const onLayout = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _width, height) => {
      // A view that moves is measured where it is drawn: add back how far it has risen.
      below.value = Math.round(windowHeight - (y + height + (moves ? lift.value : 0)))
    })
  }, [below, lift, moves, windowHeight])

  return { lift, ref, onLayout }
}

/** Moves its children up with the keyboard. For a composer or dock that floats over a list. */
export function KeyboardLift({ children, style, reserve = 0, pointerEvents }: Props) {
  const { lift, ref, onLayout } = useLift(reserve, true)
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }))

  return (
    <Animated.View onLayout={onLayout} pointerEvents={pointerEvents} ref={ref} style={[style, moved]}>
      {children}
    </Animated.View>
  )
}

/** Makes its children's space shorter by the keyboard. For a screen whose parts stack. */
export function KeyboardRoom({ children, style, reserve = 0, pointerEvents }: Props) {
  const { lift, ref, onLayout } = useLift(reserve, false)
  const room = useAnimatedStyle(() => ({ paddingBottom: lift.value }))

  return (
    <Animated.View onLayout={onLayout} pointerEvents={pointerEvents} ref={ref} style={[style, room]}>
      {children}
    </Animated.View>
  )
}

/**
 * The gap under a composer at the bottom of a screen. `resting` is its bottom margin; pass
 * `reserve` to the `KeyboardLift` around it, so it sits `space.md` above the keyboard.
 */
export function useBottomGap(): { resting: number; reserve: number } {
  return bottomGap(useSafeAreaInsets().bottom, space.md)
}
