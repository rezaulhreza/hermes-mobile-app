/**
 * ChatHeader: the floating glass bar at the top of a chat.
 *
 *   <ChatHeader sessionId={id} storedId={params.id} profile={params.profile}
 *               fallbackTitle={params.title} showBack onBack={leave}
 *               onOpen={place => ...} onBranched={storedId => ...} />
 *
 * [back] [pill: face, title, "Agent · model · reasoning"] […]
 *
 * A tap on the pill opens the chat details sheet; "…" opens a native menu.
 * It lies over the transcript (absolute, at the top): give the list
 * `chatHeaderSpace(insets.top)` of room at its top so the newest scroll
 * position is not hidden.
 *
 * Speed: the header reads only the head of the chat (title, model, reasoning,
 * whether a turn runs), so a streamed token does not draw it. Give it stable
 * callbacks (`useEvent`), or it draws with every draw of the screen.
 */

import { useStore } from '@nanostores/react'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { BotAvatar } from '@/components/bot-sheet'
import { GlassButton, GlassPill, NativeMenu, ScrollFade } from '@/components/glass'
import { SessionActionsSheet } from '@/components/session-actions'
import { botOfBotChat } from '@/core/bots'
import { type ChatMenuId, chatMenuItems, chatSubtitle, startedWords } from '@/core/chat-header'
import type { SessionRow } from '@/core/sessions'
import { $bots } from '@/store/bots'
import { $screenHold } from '@/store/screen'
import { setConversationTitle } from '@/store/chat'
import { space } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { type ChatPlace, useChatActions } from './chat-actions'
import { ChatDetailsSheet } from './details-sheet'
import { useChatHead, useSessionRow } from './hooks'

const BAR = 48
const GAP_ABOVE = 6
const FADE_BELOW = 22

/** The room the header takes at the top of the screen. */
export function chatHeaderSpace(topInset: number): number {
  return topInset + GAP_ABOVE + BAR + space.sm
}

export interface ChatHeaderProps {
  sessionId: string | null
  /** The stored id of the route: the chat's row in the session list. */
  storedId: string
  profile?: string
  /** The title the route brought, while the chat is not open yet. */
  fallbackTitle?: string
  showBack: boolean
  onBack: () => void
  onOpen: (place: ChatPlace) => void
  onBranched: (storedId: string) => void
}

export const ChatHeader = memo(function ChatHeader({ sessionId, storedId, profile, fallbackTitle, showBack, onBack, onOpen, onBranched }: ChatHeaderProps) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const head = useChatHead(sessionId)
  const opened = head.storedId !== ''
  const listRow = useSessionRow(head.storedId || storedId)
  const bots = useStore($bots)
  const holdsScreen = useStore($screenHold) !== null
  const [details, setDetails] = useState(false)
  const [renaming, setRenaming] = useState(false)

  // The bot this chat belongs to, and the bot whose face the header shows (the main bot for a chat of the host).
  const bot = bots?.find(known => known.name === profile && !known.isDefault)
  const headBot = bot ?? bots?.find(known => (profile ? known.name === profile : known.isDefault))
  // The one long chat of a bot: the host finds it by its title, so it keeps the name of the bot.
  const botChat = (bot && !head.title ? bot : botOfBotChat(head.title, profile, bots ?? [])) ?? null
  const title = botChat ? botChat.title : head.title || fallbackTitle || 'New chat'
  const agent = headBot?.title ?? 'Hermes'
  const subtitle = chatSubtitle({ agent, title, model: head.model, reasoning: head.reasoning })

  // The list row knows the flags (pinned, archived). A chat not in the list yet still has its id and title.
  const row: SessionRow | null = useMemo(
    () => (opened ? { ...(listRow ?? { id: head.storedId, profile }), title: head.title } : null),
    [opened, listRow, head.storedId, head.title, profile]
  )

  // An action of the sheet that opens another view runs once the sheet is gone: iOS shows one sheet at a time.
  const after = useRef<(() => void) | null>(null)
  const runAfter = useCallback(() => {
    const next = after.current

    after.current = null
    next?.()
  }, [])
  const closeThen = useCallback(
    (next: () => void) => {
      after.current = next
      setDetails(false)

      // Android has no dismiss event of a modal.
      if (Platform.OS !== 'ios') {
        runAfter()
      }
    },
    [runAfter]
  )

  const onRenameField = useCallback(() => setRenaming(true), [])
  // A chat deleted from the sheet: the sheet goes first, then the chat.
  const leave = useCallback(() => (details ? closeThen(onBack) : onBack()), [details, closeThen, onBack])
  const act = useChatActions({ sessionId, row, onBack: leave, onOpen, onBranched, onRenameField })
  const onMenu = useCallback((id: string) => act(id as ChatMenuId), [act])

  const onSheetAct = useCallback(
    (id: ChatMenuId) => {
      // These leave the chat or open another view: first the sheet goes.
      if (id === 'branch' || id === 'archive' || id === 'side' || id === 'plan' || id === 'screen') {
        return closeThen(() => act(id))
      }

      act(id)
    },
    [act, closeThen]
  )
  const onSheetOpen = useCallback((place: ChatPlace) => closeThen(() => onOpen(place)), [closeThen, onOpen])
  const openDetails = useCallback(() => setDetails(true), [])
  const closeDetails = useCallback(() => setDetails(false), [])

  const menu = useMemo(
    () => chatMenuItems({ pinned: Boolean(row?.pinned), archived: Boolean(row?.archived), botChat: Boolean(botChat), holdsScreen }),
    [row?.pinned, row?.archived, botChat, holdsScreen]
  )
  // The same element on each draw, so the memoised sheet does not draw with the header.
  const sheetFace = useMemo(() => (headBot ? <BotAvatar bot={headBot} size={30} t={t} /> : null), [headBot, t])
  // The face moves while a turn runs, with one mood for the whole turn: a mood for each tool step made it flicker.
  const mood = head.running ? 'think' : 'idle'

  return (
    <>
      <View pointerEvents="box-none" style={[styles.wrap, { paddingTop: insets.top + GAP_ABOVE }]}>
        <ScrollFade edge="top" height={insets.top + GAP_ABOVE + BAR + FADE_BELOW} />
        <View pointerEvents="box-none" style={styles.bar}>
          {showBack ? <GlassButton icon="chevron-left" label="Back" onPress={onBack} /> : null}
          <GlassPill label={`Chat details: ${title}`} onPress={opened ? openDetails : undefined} style={styles.pill}>
            <View style={styles.pillBody}>
              {headBot ? <BotAvatar bot={headBot} mood={mood} size={24} t={t} /> : null}
              <View style={styles.pillText}>
                <Text numberOfLines={1} style={[styles.title, { color: t.ink }]}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text numberOfLines={1} style={[styles.subtitle, { color: t.muted }]}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            </View>
          </GlassPill>
          {opened ? (
            <NativeMenu items={menu} onSelect={onMenu}>
              <GlassButton icon="more-horizontal" label="Chat actions" />
            </NativeMenu>
          ) : (
            <View style={styles.spacer} />
          )}
        </View>
      </View>

      <ChatDetailsSheet
        archived={Boolean(row?.archived)}
        botChat={Boolean(botChat)}
        byline={[agent !== title ? agent : '', startedWords(row?.started_at)].filter(Boolean).join(' · ')}
        face={sheetFace}
        holdsScreen={holdsScreen}
        model={head.model}
        onAct={onSheetAct}
        onClose={closeDetails}
        onDismiss={runAfter}
        onOpen={onSheetOpen}
        pinned={Boolean(row?.pinned)}
        profileOf={bot ? bot.title : null}
        reasoning={head.reasoning}
        sessionId={sessionId}
        title={title}
        visible={details}
      />

      {/* Android: no text prompt. The rename field of the actions sheet. */}
      {renaming && row ? (
        <SessionActionsSheet
          onBranched={onBranched}
          onClose={() => setRenaming(false)}
          onRenamed={text => sessionId && setConversationTitle(sessionId, text)}
          only={['rename']}
          row={row}
        />
      ) : null}
    </>
  )
})

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  pill: { flex: 1, minWidth: 0 },
  pillBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  pillText: { flexShrink: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600' },
  subtitle: { fontSize: 12 },
  spacer: { width: BAR }
})
