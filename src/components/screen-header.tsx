/**
 * ScreenHeader: the top of a screen of Apps and of Settings.
 *
 *   <ScreenHeader title="Vault" trailing={<GlassButton icon="plus" label="Add" onPress={add} primary />} />
 *   <ScreenHeader leave="close" title="Terminal" />
 *
 * [back or close] [title, centred] [trailing or space]
 *
 * The round glass buttons are those of the chat header. A pushed screen has a
 * back chevron; a screen that comes up from below has a close cross. Both go
 * to the screen under it, or to its parent (`core/screen-parent`) when a
 * notification or a link opened it with nothing under it. Put the header in
 * the flow, under the top safe area: it does not float.
 */

import { router, usePathname } from 'expo-router'
import { memo, type ReactNode, useCallback } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { GlassButton } from '@/components/glass'
import { parentOf } from '@/core/screen-parent'
import { MONO, space } from '@/theme/tokens'
import { usePalette } from '@/theme/use-theme'

/** The diameter of the glass buttons: the same as in the chat header. */
export const HEADER_BUTTON = 48

export interface ScreenHeaderProps {
  title: string
  /** A short line under the title, such as a count. */
  subtitle?: string
  /** The subtitle is a path: fixed-width, cut at its start so the end shows. */
  subtitlePath?: boolean
  /** `back` for a pushed screen (default), `close` for a screen that comes up from below. */
  leave?: 'back' | 'close'
  /** In place of the plain way back: a screen that must ask first (unsaved text). */
  onLeave?: () => void
  /** At most two glass buttons. The main action of the screen is `primary`. */
  trailing?: ReactNode
  /** A place that is always dark (the terminal) keeps a dark header in light mode. */
  scheme?: 'light' | 'dark'
}

/** Back to the screen under this one, or to its parent when nothing is under it. */
export function leaveScreen(pathname: string): void {
  if (router.canGoBack()) {
    router.back()
  } else {
    router.replace(parentOf(pathname) as never)
  }
}

export const ScreenHeader = memo(function ScreenHeader({ title, subtitle, subtitlePath, leave = 'back', onLeave, trailing, scheme }: ScreenHeaderProps) {
  const t = usePalette(scheme)
  const pathname = usePathname()
  const onPress = useCallback(() => (onLeave ? onLeave() : leaveScreen(pathname)), [onLeave, pathname])

  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        <GlassButton icon={leave === 'close' ? 'x' : 'chevron-left'} label={leave === 'close' ? 'Close' : 'Back'} onPress={onPress} scheme={scheme} />
      </View>
      <View style={styles.middle}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: t.ink }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text ellipsizeMode={subtitlePath ? 'head' : 'tail'} numberOfLines={1} style={[styles.subtitle, subtitlePath && styles.path, { color: t.muted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, styles.end]}>{trailing}</View>
    </View>
  )
})

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: HEADER_BUTTON, paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.sm },
  // Each side is at least one button wide, so the title stays near the centre of the screen.
  side: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: HEADER_BUTTON },
  end: { justifyContent: 'flex-end' },
  middle: { flex: 1, alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, paddingTop: 1 },
  path: { fontFamily: MONO }
})
