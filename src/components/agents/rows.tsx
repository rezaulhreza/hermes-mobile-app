/**
 * The rows of the Agents list and of the screen of one agent. Each row is
 * memoised and takes plain values and stable callbacks, so a change in one
 * chat draws that row only.
 */

import { Feather } from '@expo/vector-icons'
import { memo, useMemo, useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
// The plain swipeable, not the Reanimated one: with a hundred rows that one cost 2 MB a row.
import Swipeable from 'react-native-gesture-handler/Swipeable'

import { BotFace } from '@/components/bot-face'
import { BotAvatar } from '@/components/bot-sheet'
import { GlassButton, NativeMenu } from '@/components/glass'
import type { Bot } from '@/core/bots'
import { defaultLook } from '@/core/avatars'
import type { FaceMood } from '@/core/face'
import { relativeTime } from '@/core/format'
import { type AgentView, agentMenu, type BotState } from '@/core/home'
import { channel, type SearchHit, sessionLine, type SessionRow, snippetParts } from '@/core/sessions'
import { fade, type Palette, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { FoldChevron, NeedsYouMark, ThinkingDots, UnreadBadge, UnreadDot } from './marks'

export const AGENT_FACE = 38
const SIDE = space.lg
/** Chats sit under the name of their agent, not under its face. */
export const CHAT_INSET = SIDE + AGENT_FACE + space.md

/** The face of an agent, drawn or a photo; a profile the list does not know gets a drawn face from its name. */
export const AgentFace = memo(function AgentFace({ bot, agentKey, mood, size, t }: { bot?: Bot; agentKey: string; mood: FaceMood; size: number; t: Palette }) {
  // An idle face is still: a hundred faces that sway and blink cost the UI thread and memory in a long list.
  const moving = mood === 'idle' ? undefined : mood

  return bot ? <BotAvatar bot={bot} mood={moving} size={size} still t={t} /> : <BotFace look={defaultLook(agentKey)} mood={moving} size={size} />
})

export interface AgentHeaderProps {
  agentKey: string
  bot?: Bot
  title: string
  state?: BotState
  mood: FaceMood
  unread: number
  needsYou: number
  /** The newest chat and when. */
  line: string
  open: boolean
  view: AgentView
  onToggle: (key: string) => void
  onOpen: (key: string) => void
  onMenu: (key: string, id: string) => void
}

/** The round glass button of an agent's menu. */
const MENU_BUTTON = 38

/** The header of one agent: tap the face or name for its screen, the chevron folds, "…" opens its menu. */
export const AgentHeader = memo(function AgentHeader({ agentKey, bot, title, state, mood, unread, needsYou, line, open, view, onToggle, onOpen, onMenu }: AgentHeaderProps) {
  const t = useTheme()
  const items = useMemo(() => agentMenu(view, title), [view, title])
  const busy = state === 'replying' || state === 'working'
  const said = [title, needsYou ? `${needsYou} ${needsYou === 1 ? 'needs' : 'need'} you` : '', busy ? 'working' : '', unread ? `${unread} unread` : ''].filter(Boolean).join(', ')

  return (
    <View style={styles.head}>
      {/* A hairline between agents, as in the design. */}
      <View pointerEvents="none" style={[styles.divider, { backgroundColor: t.line }]} />
      <Pressable
        accessibilityHint="Opens every chat of this agent"
        accessibilityLabel={said}
        accessibilityRole="button"
        onPress={() => onOpen(agentKey)}
        style={({ pressed }) => [styles.headPress, pressed && styles.pressed]}
      >
        <AgentFace agentKey={agentKey} bot={bot} mood={mood} size={AGENT_FACE} t={t} />
        <View style={styles.fill}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={[styles.name, { color: t.ink }]}>
              {title}
            </Text>
            {needsYou ? <NeedsYouMark size={16} /> : busy ? <ThinkingDots /> : null}
          </View>
          <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
            {line}
          </Text>
        </View>
        {unread ? <UnreadBadge count={unread} /> : null}
      </Pressable>
      <Pressable
        accessibilityLabel={open ? `Fold ${title}` : `Unfold ${title}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={4}
        onPress={() => onToggle(agentKey)}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      >
        <FoldChevron colour={t.muted} open={open} />
      </Pressable>
      <NativeMenu items={items} onSelect={id => onMenu(agentKey, id)} title={title}>
        <GlassButton icon="more-horizontal" label={`Options for ${title}`} size={MENU_BUTTON} />
      </NativeMenu>
    </View>
  )
})

export interface ChatRowProps {
  row: SessionRow
  title: string
  live?: 'working' | 'waiting'
  asks: boolean
  /** What still runs for it with no one watching. Empty: nothing. */
  work?: string
  /** The name of the agent, for a list that is not grouped by agent. */
  agentTitle?: string
  /** Under an agent header: inset under the name. */
  inset?: boolean
  /** True or false in the select mode; undefined outside it. */
  selected?: boolean
  onOpen: (row: SessionRow, title: string) => void
  onActions: (row: SessionRow) => void
  onSelect?: (id: string) => void
  onChange?: (row: SessionRow, change: Pick<SessionRow, 'pinned' | 'archived'>) => void
}

/** One chat: its title with a blue dot when unread, its last line, and its mark or time. */
export const ChatRow = memo(function ChatRow({ row, title, live, asks, work, agentTitle, inset, selected, onOpen, onActions, onSelect, onChange }: ChatRowProps) {
  const t = useTheme()
  const snippet = (row as SearchHit).snippet
  const line = sessionLine(row)
  const at = row.last_active ?? row.started_at
  const swipe = useRef<Swipeable>(null)
  const needs = asks || live === 'waiting'
  const act = (change: Pick<SessionRow, 'pinned' | 'archived'>) => {
    swipe.current?.close()
    onChange?.(row, change)
  }

  const body = (
    <Pressable
      accessibilityHint={onChange ? 'Hold or swipe left for more actions' : 'Hold for more actions'}
      accessibilityLabel={[title, agentTitle ?? '', needs ? 'needs you' : live === 'working' ? 'working' : '', row.unread ? 'unread' : ''].filter(Boolean).join(', ')}
      accessibilityRole="button"
      delayLongPress={350}
      onLongPress={() => (selected === undefined ? onActions(row) : onSelect?.(row.id))}
      onPress={() => (selected !== undefined ? onSelect?.(row.id) : onOpen(row, title))}
      // The row hides the actions under it until it slides, so it needs a colour of its own.
      style={({ pressed }) => [styles.chat, { paddingLeft: inset ? CHAT_INSET : SIDE, backgroundColor: pressed ? t.soft : t.bg }]}
    >
      {inset ? <GuideLine /> : null}
      {selected === undefined ? null : <Feather accessibilityLabel={selected ? 'Selected' : 'Not selected'} color={selected ? t.ink : t.muted} name={selected ? 'check-circle' : 'circle'} size={20} />}
      <View style={styles.fill}>
        <View style={styles.chatTop}>
          <Text numberOfLines={1} style={[styles.chatTitle, { color: t.ink }, row.unread && styles.bold]}>
            {title}
          </Text>
          {row.unread ? <UnreadDot /> : null}
          <View style={styles.fill} />
          {row.pinned ? <Feather color={t.muted} name="bookmark" size={12} /> : null}
          {row.source ? <Feather accessibilityLabel={channel(row.source).label} color={t.muted} name={channel(row.source).icon} size={12} /> : null}
          {needs ? <NeedsYouMark size={16} /> : live === 'working' ? <ThinkingDots /> : <Text style={[type.small, { color: t.muted }]}>{at ? relativeTime(at) : ''}</Text>}
        </View>
        {snippet ? (
          <Text numberOfLines={2} style={[type.small, styles.line, { color: t.muted }]}>
            {snippetParts(snippet).map((part, index) =>
              part.hit ? (
                <Text key={index} style={{ color: t.ink, fontWeight: '700' }}>
                  {part.text}
                </Text>
              ) : (
                part.text
              )
            )}
          </Text>
        ) : line || agentTitle ? (
          <Text numberOfLines={1} style={[type.small, styles.line, { color: t.muted }]}>
            {agentTitle ? (line ? `${agentTitle} · ${line}` : agentTitle) : line}
          </Text>
        ) : null}
        {work ? (
          <Text numberOfLines={1} style={[type.small, { color: t.ink }]}>
            {work}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )

  if (!onChange) {
    return body
  }

  return (
    <Swipeable
      friction={2}
      overshootRight={false}
      ref={swipe}
      renderRightActions={() => (
        <View style={styles.swipe}>
          <Pressable accessibilityLabel={row.pinned ? `Unpin ${title}` : `Pin ${title}`} accessibilityRole="button" onPress={() => act({ pinned: !row.pinned })} style={[styles.swipeAction, { backgroundColor: t.soft }]}>
            <Feather color={t.ink} name="bookmark" size={20} />
            <Text style={[type.small, { color: t.ink }]}>{row.pinned ? 'Unpin' : 'Pin'}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel={row.archived ? `Move ${title} back` : `Archive ${title}`}
            accessibilityRole="button"
            onPress={() => act({ archived: !row.archived })}
            style={[styles.swipeAction, { backgroundColor: t.paper }]}
          >
            <Feather color={t.ink} name="archive" size={20} />
            <Text style={[type.small, { color: t.ink }]}>{row.archived ? 'Move back' : 'Archive'}</Text>
          </Pressable>
        </View>
      )}
      rightThreshold={40}
    >
      {body}
    </Swipeable>
  )
})

/** The thin line down the left of an open agent's chats, under the middle of its face. */
const GuideLine = memo(function GuideLine() {
  const t = useTheme()

  return <View pointerEvents="none" style={[styles.guide, { backgroundColor: fade(t.ink, 0.16) }]} />
})

/** "All chats" under the first chats of an open agent: opens its screen. */
export const AllChatsRow = memo(function AllChatsRow({ agentKey, title, onOpen }: { agentKey: string; title: string; onOpen: (key: string) => void }) {
  const t = useTheme()

  return (
    <Pressable accessibilityLabel={`All chats with ${title}`} accessibilityRole="button" onPress={() => onOpen(agentKey)} style={({ pressed }) => [styles.all, pressed && styles.pressed]}>
      <GuideLine />
      <Text style={[type.small, styles.allText, { color: t.ink }]}>All chats</Text>
      <Feather color={t.muted} name="chevron-right" size={14} />
    </Pressable>
  )
})

/** An open agent with no chat yet. */
export const NoChatsRow = memo(function NoChatsRow({ title }: { title: string }) {
  const t = useTheme()

  return (
    <View style={styles.all}>
      <GuideLine />
      <Text style={[type.small, { color: t.muted }]}>No chats with {title} yet.</Text>
    </View>
  )
})

/** The heading of a day group: Unread, Today, This week, Earlier. */
export const DayHeading = memo(function DayHeading({ title }: { title: string }) {
  const t = useTheme()

  return (
    <Text accessibilityRole="header" style={[styles.day, { color: t.muted }]}>
      {title}
    </Text>
  )
})

/** The Catch up row on top of the Agents list: what is unread or needs you, across all agents. */
export const CatchUpRow = memo(function CatchUpRow({ line, count, onPress }: { line: string; count: number; onPress: () => void }) {
  const t = useTheme()

  return (
    <Pressable
      accessibilityHint="Opens one card for each chat"
      accessibilityLabel={`Catch up, ${line}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.catchUp, { backgroundColor: t.soft }, pressed && styles.pressed]}
    >
      <View style={styles.catchUpIcon}>
        <Feather color={t.ink} name="inbox" size={24} />
      </View>
      <View style={styles.fill}>
        <Text style={[styles.name, { color: t.ink }]}>Catch up</Text>
        <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
          {line}
        </Text>
      </View>
      {/* The primary colour, not the blue of unread: it counts everything that waits, not one chat. */}
      <View accessibilityElementsHidden style={[styles.catchUpBadge, { backgroundColor: t.accentFill }]}>
        <Text style={[styles.catchUpCount, { color: t.onAccent }]}>{count > 99 ? '99+' : count}</Text>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: SIDE, paddingRight: space.sm, minHeight: 64 },
  headPress: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flexShrink: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  iconButton: { width: TOUCH - 4, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  chat: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 9, paddingRight: SIDE },
  chatTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chatTitle: { flexShrink: 1, fontSize: 15, fontWeight: '400' },
  bold: { fontWeight: '600' },
  line: { lineHeight: 18 },
  swipe: { flexDirection: 'row' },
  swipeAction: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 4 },
  all: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingLeft: CHAT_INSET, paddingRight: SIDE, paddingBottom: space.sm },
  allText: { fontWeight: '600' },
  day: { fontSize: 13, fontWeight: '600', paddingHorizontal: SIDE, paddingTop: space.lg, paddingBottom: space.xs },
  catchUp: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: SIDE, marginBottom: space.sm, padding: space.md, borderRadius: 18 },
  guide: { position: 'absolute', left: SIDE + AGENT_FACE / 2 - 1, top: 0, bottom: 0, width: 2, borderRadius: 1 },
  divider: { position: 'absolute', top: 0, left: SIDE, right: SIDE, height: StyleSheet.hairlineWidth },
  catchUpIcon: { width: AGENT_FACE, height: AGENT_FACE, alignItems: 'center', justifyContent: 'center' },
  catchUpBadge: { minWidth: 28, height: 28, paddingHorizontal: 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  catchUpCount: { fontSize: 15, fontWeight: '700' }
})
