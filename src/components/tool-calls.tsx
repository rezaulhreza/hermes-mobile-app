import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'
import { ActivityIndicator, type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'

import { SentAttachments } from '@/components/attachments'
import type { ViewerTarget } from '@/components/attachment-viewer'
import type { ToolTarget } from '@/components/tool-sheet'
import type { SentAttachment } from '@/core/attachments'
import { duration } from '@/core/format'
import type { ToolCall, ToolGroup } from '@/core/tool-groups'
import { hasToolDetail } from '@/core/tools'
import { tap } from '@/native/haptics'
import { $toolProgress } from '@/store/tool-progress'
import { space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

// The left edge of the text of a row: right of its 15 pt mark and the gap.
const TEXT_INSET = 23
// Quick, with no bounce in the height. The same spring as a bot that folds open (bot-thread.tsx).
const FOLD = { damping: 26, stiffness: 260, mass: 0.9 }

interface Handlers {
  onTool: (tool: ToolTarget) => void
  onOpen: (target: ViewerTarget) => void
}

/** Running, failed or done: the mark at the start of a row. */
function Mark({ running, failed }: { running: boolean; failed: boolean }) {
  const t = useTheme()

  if (running) {
    return <ActivityIndicator color={t.muted} size="small" style={styles.mark} />
  }

  return <Feather color={failed ? t.red : t.green} name={failed ? 'x' : 'check'} size={15} />
}

/** One tool call: its name and short description. A tap opens the input and the output. */
export function ToolCallRow({ item, onTool, onOpen }: { item: ToolCall } & Handlers) {
  const t = useTheme()
  const opens = hasToolDetail(item)
  // The capture of the screen that the tool took: what the agent saw.
  const capture: SentAttachment[] = item.picture ? [{ name: item.picture.split(/[\\/]/).pop() ?? 'capture', kind: 'image', path: item.picture }] : []

  return (
    <View style={styles.block}>
      <Pressable
        accessibilityHint={opens ? 'Opens the input and the output' : undefined}
        accessibilityLabel={`${item.name} ${item.detail}${item.failed ? ', failed' : ''}`.trim()}
        accessibilityRole="button"
        disabled={!opens && item.state !== 'done'}
        hitSlop={6}
        onPress={() => onTool(item)}
        style={({ pressed }) => [styles.row, pressed && styles.dim]}
      >
        <Mark failed={Boolean(item.failed)} running={item.state === 'running'} />
        <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.muted }]}>
          <Text style={{ color: item.failed ? t.red : t.ink, fontWeight: '600' }}>{item.name}</Text>
          {item.detail ? `  ${item.detail}` : ''}
        </Text>
        {item.durationS !== undefined ? <Text style={[type.small, { color: t.muted }]}>{duration(item.durationS)}</Text> : null}
        {opens || item.state === 'done' ? <Feather color={t.muted} name="chevron-right" size={15} /> : null}
      </Pressable>
      {item.state === 'running' ? <ToolProgress id={item.toolId} /> : null}
      {capture.length ? <SentAttachments items={capture} onOpen={index => onOpen({ items: capture, index })} /> : null}
    </View>
  )
}

/** How far a long tool call is, as its MCP server reports it. Only this line draws again on each report. */
function ToolProgress({ id }: { id: string }) {
  const t = useTheme()
  const words = useStore($toolProgress, { keys: [id] })[id]

  return words ? (
    <Text numberOfLines={1} style={[type.small, styles.progress, { color: t.muted }]}>
      {words}
    </Text>
  ) : null
}

/**
 * Calls that ran one after another, as one row: "Read 12 files, ran 4
 * commands". The call that runs now shows on the row, so the user sees the
 * work go on with the group shut. A tap folds the calls open.
 */
export function ToolGroupRow({ group, onTool, onOpen }: { group: ToolGroup } & Handlers) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const progress = useSharedValue(0)
  const height = useSharedValue(0)
  // The calls stay drawn while the fold shuts, then leave: a shut group costs no rows.
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    // Reanimated skips the spring when the system asks for reduced motion.
    progress.value = withSpring(open ? 1 : 0, FOLD)

    if (open) {
      return
    }

    const timer = setTimeout(() => setDrawn(false), 450)

    return () => clearTimeout(timer)
  }, [open, progress])

  const toggle = () => {
    if (!open) {
      tap()
      setDrawn(true)
    }

    setOpen(value => !value)
  }

  // A call that joins while the group is open takes its place at once: a timed height bounced on every call.
  const onLayout = (event: LayoutChangeEvent) => {
    height.value = event.nativeEvent.layout.height
  }

  const fold = useAnimatedStyle(() => ({ height: height.value * progress.value }))
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 90}deg` }] }))
  const { live, failed, calls } = group
  const failedWords = failed ? `${failed} failed` : ''

  return (
    <View style={styles.block}>
      <Pressable
        accessibilityHint={open ? 'Hides the calls' : 'Shows each call'}
        accessibilityLabel={[group.summary, failedWords, live ? `now ${live.name} ${live.detail}`.trim() : ''].filter(Boolean).join(', ')}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={6}
        onPress={toggle}
        style={({ pressed }) => [styles.row, pressed && styles.dim]}
      >
        <Mark failed={failed > 0} running={live !== null} />
        <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.muted }]}>
          <Text style={{ color: t.ink, fontWeight: '600' }}>{group.summary}</Text>
          {live ? `  ${live.detail || live.name}` : ''}
        </Text>
        {/* Out of the line that is cut short: a failure always shows. */}
        {failed ? <Text style={[type.small, { color: t.red }]}>{failedWords}</Text> : null}
        <Animated.View style={chevron}>
          <Feather color={t.muted} name="chevron-right" size={15} />
        </Animated.View>
      </Pressable>
      {live && !open ? <ToolProgress id={live.toolId} /> : null}
      {drawn ? (
        // The calls are laid out in full out of the flow, and the fold shows as much of them as it is open.
        <Animated.View style={[styles.fold, fold]}>
          <View onLayout={onLayout} style={styles.measure}>
            <View style={[styles.calls, { borderLeftColor: t.line }]}>
              {calls.map(call => (
                <ToolCallRow item={call} key={call.key} onOpen={onOpen} onTool={onTool} />
              ))}
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: space.sm, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mark: { width: 15, height: 15 },
  fill: { flex: 1 },
  dim: { opacity: 0.6 },
  progress: { paddingLeft: TEXT_INSET, fontVariant: ['tabular-nums'] },
  fold: { alignSelf: 'stretch', overflow: 'hidden', marginTop: -space.sm },
  measure: { position: 'absolute', left: 0, right: 0, top: 0 },
  calls: { marginLeft: 7, paddingLeft: TEXT_INSET - 8, paddingTop: space.sm, gap: space.sm, borderLeftWidth: StyleSheet.hairlineWidth }
})
