/**
 * GlassView: a surface of glass that content can scroll under.
 *
 *   <GlassView style={{ borderRadius: 24 }} interactive>{children}</GlassView>
 *
 * - iOS 26: the system Liquid Glass (`expo-glass-effect`).
 * - Older iOS: a blur (`expo-blur`) under the palette's `glass` tint.
 * - Android, or a build without the blur: the tint only.
 * - "Reduce transparency" on: a plain `paper` surface.
 *
 * Props: every `View` prop, plus `interactive` (the system glass reacts to a
 * touch) and `edge` (a hairline edge, on by default). Caution: interactive
 * glass takes the touch itself, so a Pressable around it gets no press. Inside
 * a button give the glass `pointerEvents="none"` and leave `interactive` off.
 * Give the shape (`borderRadius`) in `style`: the glass follows it.
 */

import { useStore } from '@nanostores/react'
import { requireOptionalNativeModule } from 'expo'
import { GlassView as SystemGlass, isGlassEffectAPIAvailable } from 'expo-glass-effect'
import { atom, onMount } from 'nanostores'
import { type ComponentType, memo } from 'react'
import { AccessibilityInfo, Platform, StyleSheet, useColorScheme, View, type ViewProps } from 'react-native'

import { glassMode, type GlassMode } from '@/core/glass'
import { usePalette } from '@/theme/use-theme'

/** The user's "Reduce transparency". One listener for the whole app, open only while a glass is on screen. */
const $reduceTransparency = atom(false)

onMount($reduceTransparency, () => {
  void AccessibilityInfo.isReduceTransparencyEnabled()
    .then(value => $reduceTransparency.set(value))
    .catch(() => undefined)
  const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', value => $reduceTransparency.set(value))

  return () => subscription.remove()
})

function hasSystemGlass(): boolean {
  try {
    return Platform.OS === 'ios' && requireOptionalNativeModule('ExpoGlassEffect') !== null && isGlassEffectAPIAvailable()
  } catch {
    return false
  }
}

/** Read once: neither can change while the app runs. */
const NATIVE_GLASS = hasSystemGlass()
const BLUR_MODULE = Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur') !== null

/** Loaded only where it is in the build, so a build without it does not ask for its native view. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const BlurView: ComponentType<{ intensity: number; tint: string; style: object }> | null = BLUR_MODULE ? require('expo-blur').BlurView : null

/** The way glass is drawn on this phone now. For a part that must differ (a solid fill under "Reduce transparency"). */
export function useGlassMode(): GlassMode {
  const reduceTransparency = useStore($reduceTransparency)

  return glassMode({ os: Platform.OS, nativeGlass: NATIVE_GLASS, blur: BLUR_MODULE, reduceTransparency })
}

export interface GlassViewProps extends ViewProps {
  interactive?: boolean
  edge?: boolean
  /** A place that is always dark (the terminal) draws dark glass in light mode too. */
  scheme?: 'light' | 'dark'
}

export const GlassView = memo(function GlassView({ interactive, edge = true, scheme: forced, style, children, ...rest }: GlassViewProps) {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const scheme = forced ?? system
  const t = usePalette(forced)
  const mode = useGlassMode()
  const edgeStyle = edge ? { borderWidth: StyleSheet.hairlineWidth, borderColor: t.glassEdge } : null

  if (mode === 'glass') {
    return (
      <SystemGlass colorScheme={scheme} glassEffectStyle="regular" isInteractive={interactive} style={[styles.clip, style]} {...rest}>
        {children}
      </SystemGlass>
    )
  }

  if (mode === 'blur' && BlurView) {
    return (
      <View style={[styles.clip, edgeStyle, { backgroundColor: t.glass }, style]} {...rest}>
        <BlurView intensity={40} style={StyleSheet.absoluteFill} tint={scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} />
        {children}
      </View>
    )
  }

  return (
    <View style={[styles.clip, edgeStyle, { backgroundColor: mode === 'solid' ? t.paper : t.glass }, style]} {...rest}>
      {children}
    </View>
  )
})

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' }
})
