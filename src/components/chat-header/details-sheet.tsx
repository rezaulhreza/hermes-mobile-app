/**
 * ChatDetailsSheet: what the title pill of a chat opens. A native page sheet
 * with the title, quick actions, the model, the context used, and the places
 * of the chat. It reads the host's usage report once each time it opens.
 */

import { Feather } from '@expo/vector-icons'
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { NativeMenu } from '@/components/glass'
import type { IconName } from '@/components/ui'
import { type ChatMenuId, reasoningWord, remoteScreenLabel, usageFacts, type UsageFacts } from '@/core/chat-header'
import type { MenuItem } from '@/core/menu'
import { modelLabel } from '@/core/models'
import { loadSessionUsage } from '@/store/chat'
import { fade, radius, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import type { ChatPlace } from './chat-actions'

export interface ChatDetailsSheetProps {
  visible: boolean
  sessionId: string | null
  title: string
  /** "Hermes · started today at 9:12 am". */
  byline: string
  face: ReactNode
  model: string
  reasoning: string
  pinned: boolean
  archived: boolean
  /** The long chat of a bot: no pin, rename, archive or delete. */
  botChat: boolean
  holdsScreen: boolean
  /** The name of the bot when the chat belongs to one: its profile and settings can open. */
  profileOf: string | null
  onAct: (id: ChatMenuId) => void
  onOpen: (place: ChatPlace) => void
  onClose: () => void
  /** iOS: the sheet is gone from the screen. */
  onDismiss: () => void
}

const EXPORT_ITEMS: MenuItem[] = [
  { id: 'export-markdown', title: 'Markdown', subtitle: 'To read', icon: 'doc.text' },
  { id: 'export-json', title: 'JSON', subtitle: 'All data', icon: 'curlybraces' }
]

const NO_FACTS: UsageFacts = { contextPercent: null, cost: null }

export const ChatDetailsSheet = memo(function ChatDetailsSheet(props: ChatDetailsSheetProps) {
  const t = useTheme()

  return (
    <Modal animationType="slide" onDismiss={props.onDismiss} onRequestClose={props.onClose} presentationStyle="pageSheet" visible={props.visible}>
      {/* The modal mounts its content only while it is on screen. The body stays while the sheet slides down. */}
      <View style={[styles.fill, { backgroundColor: t.bg }]}>
        <Body {...props} />
      </View>
    </Modal>
  )
})

function Body({ visible, sessionId, title, byline, face, model, reasoning, pinned, archived, botChat, holdsScreen, profileOf, onAct, onOpen, onClose }: ChatDetailsSheetProps) {
  const t = useTheme()
  const [facts, setFacts] = useState<UsageFacts>(NO_FACTS)

  // One read each time the sheet opens. A late answer after the sheet closed is dropped.
  useEffect(() => {
    if (!sessionId || !visible) {
      return
    }

    let live = true

    loadSessionUsage(sessionId)
      .then(usage => live && setFacts(usageFacts(usage)))
      .catch(() => undefined)

    return () => {
      live = false
    }
  }, [sessionId, visible])

  const onExport = useMemo(() => (id: string) => onAct(id as ChatMenuId), [onAct])
  const card = { backgroundColor: fade(t.ink, 0.06), borderColor: t.glassEdge }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.head}>
        {face}
        <View style={styles.fill}>
          <Text numberOfLines={2} style={[type.heading, { color: t.ink }]}>
            {title}
          </Text>
          {byline ? <Text style={[type.small, styles.byline, { color: t.muted }]}>{byline}</Text> : null}
        </View>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={8} onPress={onClose} style={[styles.close, { backgroundColor: fade(t.ink, 0.08) }]}>
          <Feather color={t.muted} name="x" size={18} />
        </Pressable>
      </View>

      <View style={styles.quick}>
        {botChat ? null : <Quick icon="bookmark" label={pinned ? 'Unpin' : 'Pin'} onPress={() => onAct('pin')} />}
        {botChat ? null : <Quick icon="edit-2" label="Rename" onPress={() => onAct('rename')} />}
        <Quick icon="git-branch" label="Branch" onPress={() => onAct('branch')} />
        <NativeMenu items={EXPORT_ITEMS} onSelect={onExport} style={styles.fill}>
          <Quick icon="share" label="Export" />
        </NativeMenu>
        {botChat ? null : <Quick icon={archived ? 'inbox' : 'archive'} label={archived ? 'Unarchive' : 'Archive'} onPress={() => onAct('archive')} />}
      </View>

      <View style={[styles.card, card]}>
        <Row label="Model" onPress={sessionId ? () => onOpen('model') : undefined}>
          <Text numberOfLines={1} style={[type.body, styles.value, { color: t.ink }]}>
            {model ? modelLabel(model) : 'The default of the host'}
          </Text>
          {reasoningWord(reasoning) ? <Text style={[type.body, { color: t.muted }]}>{reasoningWord(reasoning)}</Text> : null}
        </Row>
        {facts.contextPercent !== null ? (
          <Row label="Context used">
            <ContextRing percent={facts.contextPercent} />
            <Text style={[type.body, { color: t.ink }]}>{facts.contextPercent}%</Text>
          </Row>
        ) : null}
        {facts.cost !== null ? (
          <Row label="Cost">
            <Text style={[type.body, { color: t.ink }]}>{facts.cost}</Text>
          </Row>
        ) : null}
      </View>

      <View style={[styles.card, card]}>
        {profileOf ? <Row label={`Profile and settings of ${profileOf}`} onPress={() => onOpen('profile')} strong /> : null}
        <Row label="Plan and agents" onPress={() => onOpen('plan')} strong />
        <Row label={remoteScreenLabel(holdsScreen)} onPress={() => onOpen('screen')} strong />
      </View>

      {botChat ? null : (
        <View style={[styles.card, card]}>
          <Pressable accessibilityRole="button" onPress={() => onAct('delete')} style={({ pressed }) => [styles.row, pressed && { backgroundColor: fade(t.ink, 0.06) }]}>
            <Text style={[type.body, { color: t.red }]}>Delete chat</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  )
}

function Quick({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  const t = useTheme()

  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}>
      <Feather color={t.ink} name={icon} size={22} />
      <Text style={[styles.quickLabel, { color: t.ink }]}>{label}</Text>
    </Pressable>
  )
}

/** A line of a card. The first line of a card has no rule over it: the card's rows are drawn with a rule under all but the last. */
function Row({ label, onPress, strong, children }: { label: string; onPress?: () => void; strong?: boolean; children?: ReactNode }) {
  const t = useTheme()
  const body = (
    <>
      <Text numberOfLines={1} style={[type.body, strong ? styles.fill : styles.label, { color: strong ? t.ink : t.muted }]}>
        {label}
      </Text>
      {children}
      {onPress ? <Feather color={t.muted} name="chevron-right" size={16} /> : null}
    </>
  )

  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, styles.rule, { borderTopColor: t.glassEdge }, pressed && { backgroundColor: fade(t.ink, 0.06) }]}>
      {body}
    </Pressable>
  ) : (
    <View style={[styles.row, styles.rule, { borderTopColor: t.glassEdge }]}>{body}</View>
  )
}

const RING = 18
const STROKE = 3
const CIRCUMFERENCE = 2 * Math.PI * ((RING - STROKE) / 2)

function ContextRing({ percent }: { percent: number }) {
  const t = useTheme()
  const r = (RING - STROKE) / 2

  return (
    <Svg height={RING} width={RING}>
      <Circle cx={RING / 2} cy={RING / 2} fill="none" r={r} stroke={fade(t.ink, 0.15)} strokeWidth={STROKE} />
      <Circle
        cx={RING / 2}
        cy={RING / 2}
        fill="none"
        r={r}
        transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        stroke={t.ink}
        strokeDasharray={`${(CIRCUMFERENCE * percent) / 100} ${CIRCUMFERENCE}`}
        strokeLinecap="round"
        strokeWidth={STROKE}
      />
    </Svg>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingTop: space.lg, paddingBottom: space.xxl, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg + 4 },
  byline: { paddingTop: 2 },
  close: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  quick: { flexDirection: 'row', paddingHorizontal: space.sm },
  quickItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 64 },
  quickLabel: { fontSize: 12 },
  pressed: { opacity: 0.6 },
  card: { marginHorizontal: space.lg, borderRadius: radius.md + 2, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, minHeight: TOUCH + 6, paddingHorizontal: space.md + 2 },
  // Each row has a rule over it; the card's own edge hides the first one under the border.
  rule: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: -StyleSheet.hairlineWidth },
  label: { flex: 1 },
  value: { flexShrink: 1, textAlign: 'right' }
})
