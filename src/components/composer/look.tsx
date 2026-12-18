/**
 * The look of the message composer, in one place. The composer's structure and behaviour are in
 * `composer.tsx`; this file has its surfaces, sizes and colours. The glass skin replaces
 * `ComposerSurface` and the colours here, and nothing else.
 */

import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'

import { radius, space } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

/** A round button inside the pill: attach, microphone, Live voice, Send. */
export const PILL_BUTTON = 44
/** A round button of the dictation row: Stop and Send. */
export const DICTATION_BUTTON = 40

/** The surface of the composer: a pill while the user types, a card of two rows while they dictate. */
export function ComposerSurface({ tall, children }: { tall: boolean; children: ReactNode }) {
  const t = useTheme()

  return <View style={[tall ? look.card : look.pill, { backgroundColor: t.paper, borderColor: t.line }]}>{children}</View>
}

/** The colours of the composer for the theme of this moment. */
export function useComposerColours() {
  const t = useTheme()

  return {
    ink: t.ink,
    muted: t.muted,
    /** The quiet dots of the waveform. */
    quiet: t.line,
    /** The strong round button: Live voice, Send. Ink on the inverse colour, so it reads in both themes. */
    strong: t.ink,
    onStrong: t.paper,
    /** The soft round button: Stop. */
    soft: t.soft,
    sheet: t.paper,
    line: t.line,
    pressed: t.soft
  }
}

const round = (size: number): ViewStyle => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' })

export const look = StyleSheet.create({
  /** Under the composer: the space to the edge of the screen. */
  dock: { marginHorizontal: space.md, gap: space.sm },
  pill: { minHeight: 52, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, padding: 4, gap: space.xs },
  card: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, paddingTop: space.md, paddingHorizontal: space.sm, paddingBottom: space.sm, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  dictationRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { flex: 1, minHeight: PILL_BUTTON, maxHeight: 160, paddingHorizontal: space.xs, paddingTop: 11, paddingBottom: 11 },
  inputEmpty: { height: PILL_BUTTON },
  dictationInput: { minHeight: 22, maxHeight: 160, paddingHorizontal: space.sm, paddingTop: 2, paddingBottom: 2 },
  pillButton: round(PILL_BUTTON),
  dictationButton: round(DICTATION_BUTTON),
  stopMark: { width: 13, height: 13, borderRadius: 3 },
  steer: { minHeight: PILL_BUTTON, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill },
  chips: { gap: space.sm, paddingHorizontal: space.xs, paddingTop: space.xs },
  list: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: PILL_BUTTON, paddingHorizontal: space.md },
  fill: { flex: 1 },
  dim: { opacity: 0.55 },
  wave: { flex: 1, minWidth: 0, height: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, overflow: 'hidden' },
  bar: { width: 2, borderRadius: 1 },
  live: { fontStyle: 'italic' }
})
