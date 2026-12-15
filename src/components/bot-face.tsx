import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg'

import { isDarkColour, type Look, paint } from '@/core/avatars'
import { blendPose, faceOffset, type FaceMood, facePose, isBusyMood } from '@/core/face'

const MovingEllipse = Animated.createAnimatedComponent(Ellipse)
const MovingCircle = Animated.createAnimatedComponent(Circle)

/** How long the moving face takes from its start pose to the far end and back. */
const FACE_CLOCK_MS = 24_000

/**
 * The drawn avatar of a bot: its shape in its colour, with two eyes. The
 * shapes and the place of the eyes are the desktop app's (`shapeNode` and
 * `BotFace` of its `hermes-bots` plugin), in the same box of 40 by 40, so a
 * bot has one face on both.
 *
 * With a `mood` the face moves as the desktop's does: idle sways and blinks,
 * work and think lean, look about and pulse three dots under the eyes. With
 * no mood, or when the phone asks for less motion, the face is still.
 */
export function BotFace({ look, size, mood }: { look: Look; size: number; mood?: FaceMood }) {
  const reduce = useReducedMotion()

  return mood && !reduce ? <MovingFace look={look} mood={mood} size={size} /> : <StillFace busy={isBusyMood(mood)} look={look} size={size} />
}

function colours(look: Look) {
  const dark = isDarkColour(look.color)

  return {
    body: paint(look.color),
    eye: dark ? 'rgba(232,220,195,0.95)' : 'rgba(0,0,0,0.85)',
    light: dark ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.85)'
  }
}

// The cloud sits lower in its box, and the tip of a triangle and of a drop is too thin for eyes.
const eyeLine = (look: Look) => (look.shape === 'cloud' ? 22 : look.shape === 'triangle' || look.shape === 'drop' ? 23.5 : 17.2)

/** The body of the face, with no eyes. */
function Body({ look, colour }: { look: Look; colour: string }) {
  // A corner drawn with a wide round line is a soft corner.
  const soft = { fill: colour, stroke: colour, strokeWidth: 7, strokeLinejoin: 'round' as const }

  return look.shape === 'squircle' ? (
    <Rect fill={colour} height={34} rx={11} width={34} x={3} y={3} />
  ) : look.shape === 'pill' ? (
    <Rect fill={colour} height={26} rx={13} width={36} x={2} y={7} />
  ) : look.shape === 'triangle' ? (
    <Path d="M20 5.5 L36 33.5 L4 33.5 Z" {...soft} />
  ) : look.shape === 'hexagon' ? (
    <Path d="M20 3.5 L34.5 11.75 L34.5 28.25 L20 36.5 L5.5 28.25 L5.5 11.75 Z" {...soft} />
  ) : look.shape === 'cloud' ? (
    <Path d="M11 32 a7.5 7.5 0 0 1 -1 -14.9 A9.5 9.5 0 0 1 29 12.5 A7 7 0 0 1 30 32 Z" fill={colour} />
  ) : look.shape === 'drop' ? (
    <Path d="M20 3 C20 3 6 20 6 27 a14 13.5 0 0 0 28 0 C34 20 20 3 20 3 Z" fill={colour} />
  ) : (
    <Circle cx={20} cy={20} fill={colour} r={17.5} />
  )
}

/**
 * The dots of a busy face sit under its eyes, where a mouth is, in the colour
 * of the eyes. The desktop draws them under the body, in a taller box; the
 * phone keeps the box square, so a face takes the same room in every row.
 */
const DOT_X = [16.4, 20, 23.6]
const dotLine = (look: Look) => eyeLine(look) + 7.2

function StillFace({ look, size, busy }: { look: Look; size: number; busy: boolean }) {
  const paint = colours(look)
  const eyeY = eyeLine(look)
  const ry = busy ? 2.6 : 2.3

  return (
    <Svg height={size} viewBox="0 0 40 40" width={size}>
      <Body colour={paint.body} look={look} />
      <Ellipse cx={15.4} cy={eyeY} fill={paint.eye} rx={2.2} ry={ry} />
      <Ellipse cx={24.6} cy={eyeY} fill={paint.eye} rx={2.2} ry={ry} />
      <Circle cx={14.8} cy={eyeY - 0.7} fill={paint.light} r={0.65} />
      <Circle cx={24} cy={eyeY - 0.7} fill={paint.light} r={0.65} />
      {busy ? DOT_X.map(x => <Circle cx={x} cy={dotLine(look)} fill={paint.eye} key={x} opacity={0.6} r={1.15} />) : null}
    </Svg>
  )
}

/** A face that moves. Each one keeps its own clock on the UI thread, and the clock stops when the face leaves the screen. */
function MovingFace({ look, size, mood }: { look: Look; size: number; mood: FaceMood }) {
  const paint = colours(look)
  const eyeY = eyeLine(look)
  const dotY = dotLine(look)
  const busy = isBusyMood(mood)
  const offset = faceOffset(look.color + look.shape)
  // A clock on the UI thread. It runs forward and back, so the face moves with no jump at the end.
  const clock = useSharedValue(0)
  const now = useSharedValue<FaceMood>(mood)
  const before = useSharedValue<FaceMood>(mood)
  // 1 when the face has the pose of its mood; from 0 after a change, so the change does not jump.
  const settled = useSharedValue(1)

  useEffect(() => {
    clock.value = withRepeat(withTiming(1, { duration: FACE_CLOCK_MS, easing: Easing.linear }), -1, true)

    return () => cancelAnimation(clock)
  }, [clock])

  useEffect(() => {
    if (now.value !== mood) {
      before.value = now.value
      now.value = mood
      settled.value = 0
      settled.value = withTiming(1, { duration: 400 })
    }
  }, [mood, now, before, settled])

  const poseAt = (time: number, current: FaceMood, previous: FaceMood, blend: number) => {
    'worklet'

    const target = facePose(current, time)

    return blend >= 1 ? target : blendPose(facePose(previous, time), target, 1 - (1 - blend) ** 2)
  }

  // Reanimated 4 tracks a shared value only when the worklet reads it (not a helper it calls),
  // so every style reads clock, now, before and settled in its own body.
  const head = useAnimatedStyle(() => {
    const p = poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value)

    return { transform: [{ rotate: `${p.tilt}deg` }, { scaleX: p.squash }] }
  })
  const left = useAnimatedProps(() => {
    const p = poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value)

    return { cx: 15.4 + p.gazeX, cy: eyeY + p.gazeY, ry: p.blink ? 0.35 : busy ? 2.6 : 2.3 }
  })
  const right = useAnimatedProps(() => {
    const p = poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value)

    return { cx: 24.6 + p.gazeX, cy: eyeY + p.gazeY, ry: p.blink ? 0.35 : busy ? 2.6 : 2.3 }
  })
  const leftLight = useAnimatedProps(() => {
    const p = poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value)

    return { cx: 14.8 + p.gazeX, cy: eyeY - 0.7 + p.gazeY, opacity: p.blink ? 0 : 1 }
  })
  const rightLight = useAnimatedProps(() => {
    const p = poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value)

    return { cx: 24 + p.gazeX, cy: eyeY - 0.7 + p.gazeY, opacity: p.blink ? 0 : 1 }
  })
  const dot0 = useAnimatedProps(() => ({
    opacity: poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value).d0
  }))
  const dot1 = useAnimatedProps(() => ({
    opacity: poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value).d1
  }))
  const dot2 = useAnimatedProps(() => ({
    opacity: poseAt(offset + clock.value * (FACE_CLOCK_MS / 1000), now.value, before.value, settled.value).d2
  }))

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[styles.head, head]}>
        <Svg height={size} viewBox="0 0 40 40" width={size}>
          <Body colour={paint.body} look={look} />
          <MovingEllipse animatedProps={left} cx={15.4} cy={eyeY} fill={paint.eye} rx={2.2} ry={2.3} />
          <MovingEllipse animatedProps={right} cx={24.6} cy={eyeY} fill={paint.eye} rx={2.2} ry={2.3} />
          <MovingCircle animatedProps={leftLight} cx={14.8} cy={eyeY - 0.7} fill={paint.light} r={0.65} />
          <MovingCircle animatedProps={rightLight} cx={24} cy={eyeY - 0.7} fill={paint.light} r={0.65} />
          <MovingCircle animatedProps={dot0} cx={DOT_X[0]} cy={dotY} fill={paint.eye} opacity={0} r={1.15} />
          <MovingCircle animatedProps={dot1} cx={DOT_X[1]} cy={dotY} fill={paint.eye} opacity={0} r={1.15} />
          <MovingCircle animatedProps={dot2} cx={DOT_X[2]} cy={dotY} fill={paint.eye} opacity={0} r={1.15} />
        </Svg>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  // The head turns about a point under its middle, as the desktop's does.
  head: { transformOrigin: '50% 70%' }
})
