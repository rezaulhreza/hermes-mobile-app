/**
 * The screen of one agent: every chat it has, in day groups (Unread, Today,
 * This week, Earlier), a search, the view options of the agent, and at the
 * bottom a field that starts a new chat with it.
 */

import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useLocalSearchParams } from 'expo-router'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, type ListRenderItem, Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { FilterIcon } from '@/components/agents/filter-icon'
import { ThinkingDots } from '@/components/agents/marks'
import { AgentFace, ChatRow, DayHeading } from '@/components/agents/rows'
import { useMinute } from '@/components/agents/use-minute'
import { useStable } from '@/components/agents/use-stable'
import { BotSheet } from '@/components/bot-sheet'
import { Composer, type ComposerHandle } from '@/components/composer/composer'
import { GlassButton, GlassPill, GlassView, NativeMenu, ScrollFade } from '@/components/glass'
import { SessionActionsSheet } from '@/components/session-actions'
import { Notice } from '@/components/ui'
import { botOfBotChat } from '@/core/bots'
import { faultWords } from '@/core/format'
import { agentMenu, agentScreenItems, agentViewFor, botThreads, chatTitle, chosenView, searchChats, withAgentView } from '@/core/home'
import { rowProfile, type SessionRow, workWords } from '@/core/sessions'
import { tap } from '@/native/haptics'
import { $agentChats, clearAgentChats, loadAgentChats, loadMoreAgentChats } from '@/store/agent-chats'
import { $botRead, $bots } from '@/store/bots'
import { createConversation, sendDraft, type SendMode } from '@/store/chat'
import { $asking, $homeView, setHomeView } from '@/store/home'
import { $linkState } from '@/store/link'
import { openChat } from '@/store/pane'
import { $liveSessions, $sessions, $sessionWork, updateSession } from '@/store/sessions'
import { space, type } from '@/theme/tokens'
import { useKeyboardOpen } from '@/theme/use-keyboard'
import { useTheme } from '@/theme/use-theme'

const TOP_BAR = 60
const SEARCH = 48
const BOTTOM = 96

type Row = ReturnType<typeof agentScreenItems>[number]

const say = (error: unknown) => Alert.alert('That did not work', faultWords(error))

export default function AgentScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const { key } = useLocalSearchParams<{ key: string }>()
  const bots = useStore($bots)
  const bot = bots?.find(known => known.name === key)
  const main = bots?.find(known => known.isDefault)?.name ?? 'default'
  const sessions = useStore($sessions)
  const chats = useStore($agentChats)
  const live = useStore($liveSessions)
  const work = useStore($sessionWork)
  const read = useStore($botRead)
  const asking = useStore($asking)
  const homeView = useStore($homeView)
  const linkState = useStore($linkState)
  const now = useMinute()
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState(false)
  const [acting, setActing] = useState<SessionRow | null>(null)
  const actingBot = acting ? botOfBotChat(acting.title, rowProfile(acting), bots ?? []) : undefined

  // The rows the home has for this agent show at once; the host's full list follows. The store empties when the screen closes.
  useEffect(() => {
    if (!key) {
      return
    }

    void loadAgentChats(
      key,
      $sessions.get().filter(row => (rowProfile(row) ?? main) === key)
    )

    return clearAgentChats
  }, [key, main])

  // A row the home changed since (read, pinned, renamed) is newer than the agent's own page: it wins.
  const rows = useMemo(() => {
    const fresh = new Map(sessions.map(row => [row.id, row]))

    return (chats?.rows ?? []).map(row => fresh.get(row.id) ?? row)
  }, [chats, sessions])

  const thread = useMemo(
    () => botThreads({ rows, bots: bot ? [bot] : [], live, work, read, asking, narrowed: false, view: homeView, now }).find(found => found.key === key),
    [rows, bot, live, work, read, asking, homeView, now, key]
  )
  const title = thread?.title ?? bot?.title ?? key ?? ''
  const view = agentViewFor(homeView, key ?? '')
  const items = useMemo(() => agentScreenItems(searchChats(thread?.chats ?? [], query), now), [thread, query, now])
  const menu = useMemo(() => agentMenu(view, title).map(item => (item.children && item.inline ? { ...item, children: item.children.filter(child => child.id !== 'all') } : item)), [view, title])
  const viewMenu = useMemo(() => menu.filter(item => !item.inline), [menu])

  const onMenu = useStable((id: string) => {
    const next = chosenView(view, id)

    if (next && key) {
      setHomeView(withAgentView(homeView, key, next))
    } else if (id === 'profile') {
      setDetail(true)
    }
  })

  const owner = bot?.isDefault || key === main ? undefined : key
  const start = useStable(async (text: string) => {
    const { sessionId, storedId } = await createConversation(owner)

    if (text.trim()) {
      await sendDraft(sessionId, text)
    }

    openChat({ id: storedId, live: true, profile: owner })
  })
  const onNewChatMenu = useStable(() => void start('').catch(say))

  const onOpen = useStable((row: SessionRow, rowTitle: string) => openChat({ id: row.id, title: rowTitle, profile: rowProfile(row) || undefined }))
  const onActions = useStable((row: SessionRow) => (tap(), setActing(row)))
  const onChange = useStable((row: SessionRow, change: Pick<SessionRow, 'pinned' | 'archived'>) => {
    tap()
    void updateSession(row, change).catch(() => undefined)
  })

  const renderItem = useCallback<ListRenderItem<Row>>(
    ({ item }) =>
      item.kind === 'day' ? (
        <DayHeading title={item.title} />
      ) : (
        <ChatRow
          asks={asking.has(item.row.id)}
          live={live[item.row.id]}
          onActions={onActions}
          onChange={onChange}
          onOpen={onOpen}
          row={item.row}
          title={chatTitle(item.row, title)}
          work={workWords(work[item.row.id])}
        />
      ),
    [asking, live, onActions, onChange, onOpen, title, work]
  )

  const top = insets.top + TOP_BAR + SEARCH + space.md
  const busy = thread?.state === 'replying' || thread?.state === 'working'

  return (
    <View style={[styles.fill, { backgroundColor: t.bg }]}>
      <FlatList
        ListEmptyComponent={
          !chats || chats.loading ? (
            <View style={styles.loading}>
              <ActivityIndicator accessibilityLabel="Loading chats" color={t.muted} />
            </View>
          ) : (
            <Notice
              detail={query ? 'Try other words.' : `Write below to start a chat with ${title}.`}
              icon="message-circle"
              title={query ? 'No matching chats' : view.show !== 'all' || view.activity !== 'all' ? 'No chats in this view' : 'No chats yet'}
            />
          )
        }
        ListFooterComponent={chats?.loading && items.length ? <ActivityIndicator color={t.muted} style={styles.more} /> : null}
        contentContainerStyle={[styles.list, { paddingTop: top, paddingBottom: BOTTOM + insets.bottom }]}
        data={items}
        initialNumToRender={16}
        keyExtractor={item => item.key}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        maxToRenderPerBatch={12}
        onEndReached={() => void loadMoreAgentChats()}
        onEndReachedThreshold={0.6}
        removeClippedSubviews
        renderItem={renderItem}
        windowSize={9}
      />
      <ScrollFade edge="top" height={top + space.md} />
      <ScrollFade edge="bottom" height={BOTTOM + insets.bottom + space.lg} />

      <View style={[styles.topBar, { paddingTop: insets.top }]}>
        <View style={styles.barRow}>
          <GlassButton icon="chevron-left" label="Back" onPress={() => router.back()} />
          <GlassPill label={`${title}, profile and settings`} onPress={() => (tap(), setDetail(true))} style={styles.titlePill}>
            <AgentFace agentKey={key ?? ''} bot={bot} mood={thread?.mood ?? 'idle'} size={28} t={t} />
            <Text numberOfLines={1} style={[styles.title, { color: t.ink }]}>
              {title}
            </Text>
            {busy ? <ThinkingDots /> : null}
            {thread?.unread ? <Text style={[type.small, { color: t.unread }]}>{thread.unread} unread</Text> : null}
          </GlassPill>
          <NativeMenu
            items={menu}
            onSelect={id => (id === 'new' ? onNewChatMenu() : onMenu(id))}
            title={title}
          >
            <GlassButton icon="more-horizontal" label={`Options for ${title}`} />
          </NativeMenu>
        </View>
        <GlassView interactive style={styles.search}>
          <Feather color={t.muted} name="search" size={18} />
          <TextInput
            accessibilityLabel={`Search ${title} chats`}
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={`Search ${title} chats`}
            placeholderTextColor={t.muted}
            returnKeyType="search"
            style={[styles.searchField, { color: t.ink }]}
            value={query}
          />
          <NativeMenu items={viewMenu} onSelect={onMenu} title="View options">
            <View accessibilityLabel="View options" accessibilityRole="button" style={styles.searchButton}>
              <FilterIcon colour={t.ink} />
            </View>
          </NativeMenu>
        </GlassView>
      </View>

      <NewChatComposer agentKey={key} bots={bots} linkOpen={linkState === 'open'} onStart={start} title={title} />

      <SessionActionsSheet
        onBranched={storedId => openChat({ id: storedId, profile: (acting && rowProfile(acting)) || undefined })}
        onClose={() => setActing(null)}
        only={actingBot ? ['branch', 'export-text', 'export'] : undefined}
        row={acting}
        shownTitle={actingBot?.title}
      />
      {detail && bot ? <BotSheet bot={bot} onClose={() => setDetail(false)} /> : null}
    </View>
  )
}

const NO_ATTACHMENTS: never[] = []
const NO_PLUGINS: string[] = []
const nothing = () => undefined

/**
 * The shared composer at the bottom of the screen. Typing or dictating there starts a chat with the
 * agent and opens it. Its own component, so the keyboard and the field draw it and not the list.
 */
const NewChatComposer = memo(function NewChatComposer({
  agentKey,
  bots,
  linkOpen,
  title,
  onStart
}: {
  agentKey: string | undefined
  bots: ReturnType<typeof $bots.get>
  linkOpen: boolean
  title: string
  onStart: (text: string) => Promise<void>
}) {
  const insets = useSafeAreaInsets()
  const keyboardOpen = useKeyboardOpen()
  const composer = useRef<ComposerHandle>(null)

  const onSend = useStable((text: string, _mode: SendMode) => {
    if (!text.trim()) {
      return false
    }

    // The field empties at once; on a fault the words come back so nothing is lost.
    onStart(text).catch(error => {
      composer.current?.set(text)
      say(error)
    })

    return true
  })

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'position' : undefined} pointerEvents="box-none" style={styles.composer}>
      <View style={{ marginBottom: keyboardOpen ? space.md : Math.max(insets.bottom - 10, space.md) }}>
        <Composer
          adding={false}
          bots={bots}
          linkOpen={linkOpen}
          onOpenAttachment={nothing}
          onRemoveAttachment={nothing}
          onSend={onSend}
          onStopTurn={nothing}
          placeholder={`New chat with ${title}`}
          plugins={NO_PLUGINS}
          ref={composer}
          running={false}
          self={agentKey}
          sessionId={null}
          staged={NO_ATTACHMENTS}
          startsChat
        />
      </View>
    </KeyboardAvoidingView>
  )
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  loading: { paddingTop: space.xxl, alignItems: 'center' },
  more: { paddingVertical: space.lg },
  list: { flexGrow: 1, maxWidth: 760, width: '100%', alignSelf: 'center' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.lg, gap: space.md },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOP_BAR },
  titlePill: { flex: 1 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: SEARCH, borderRadius: SEARCH / 2, paddingLeft: space.lg, paddingRight: 4 },
  searchField: { flex: 1, fontSize: 16, height: SEARCH },
  searchButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  composer: { position: 'absolute', left: 0, right: 0, bottom: 0 }
})
