import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, type ListRenderItem, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { FilterIcon } from '@/components/agents/filter-icon'
import { AgentHeader, AllChatsRow, CatchUpRow, ChatRow, DayHeading, NoChatsRow } from '@/components/agents/rows'
import { useMinute } from '@/components/agents/use-minute'
import { useStable } from '@/components/agents/use-stable'
import { BotSheet } from '@/components/bot-sheet'
import { ChannelSheet, ProjectSheet } from '@/components/channel-filter'
import { GlassButton, NativeMenu, ScrollFade } from '@/components/glass'
import { InboxPanel } from '@/components/inbox-panel'
import { SessionActionsSheet } from '@/components/session-actions'
import { Button, Notice } from '@/components/ui'
import { messageWords } from '@/core/attachments'
import { botOfBotChat, type Room } from '@/core/bots'
import { catchUpLine } from '@/core/catch-up'
import { faultWords, previewLine, relativeTime } from '@/core/format'
import {
  agentItems,
  agentViewFor,
  botThreads,
  chatTitle,
  chosenView,
  dateItems,
  DEFAULT_HOME_VIEW,
  type HomeItem,
  homeMenu,
  openThreads,
  threadLine,
  toggledThreads,
  withAgentView
} from '@/core/home'
import { bellCount } from '@/core/inbox'
import { listPaneWidth } from '@/core/layout'
import { rowProfile, type SessionRow, workWords } from '@/core/sessions'
import { linkProblem } from '@/core/workspaces'
import { tap } from '@/native/haptics'
import { $botRead, $bots, $defaultBot, $rooms, loadBots } from '@/store/bots'
import { createConversation } from '@/store/chat'
import { $schedules } from '@/store/cron'
import { $asking, $catchUpSummary, $homeView, setHomeView } from '@/store/home'
import { $linkError, $linkState, type LinkState } from '@/store/link'
import { $pane, closePane, openChat, useWide } from '@/store/pane'
import { $preferences, setPreference } from '@/store/preferences'
import { $requests } from '@/store/requests'
import {
  $liveSessions,
  $projects,
  $selectedSessions,
  $sessionProject,
  $sessions,
  $sessionsLoading,
  $sessionSource,
  $sessionSources,
  $sessionView,
  $sessionWork,
  deleteSelected,
  loadMoreSessions,
  loadProjects,
  loadSessionSources,
  refreshLiveSessions,
  refreshSessions,
  showSessionProject,
  showSessionSource,
  showSessionView,
  toggleSelected,
  updateSession
} from '@/store/sessions'
import { $activeWorkspace } from '@/store/workspaces'
import { radius, space, type } from '@/theme/tokens'
import { usePull } from '@/theme/use-pull'
import { useTheme } from '@/theme/use-theme'

import { ChatScreen } from '../chat/[id]'
import { TAB_BAR_CLEARANCE } from './_layout'

const LINK_LABEL: Record<Exclude<LinkState, 'open'>, string> = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  failed: 'Cannot reach Hermes',
  'auth-failed': 'Sign-in was refused'
}

/** The open state of the group of group chats is saved with the agents, under a key no profile can have. */
const ROOMS_KEY = '#rooms'
/** The height of the title and the glass buttons over the list. */
const TOP_BAR = 64

type Item = HomeItem | { kind: 'rooms'; key: string; rooms: Room[]; open: boolean } | { kind: 'room'; key: string; room: Room }

const say = (error: unknown) => Alert.alert('That did not work', faultWords(error))

/** The host name of an address, for a sentence: "hermes.example.com". */
function hostName(address: string | undefined): string | undefined {
  try {
    return address ? new URL(address).hostname : undefined
  } catch {
    return undefined
  }
}

export default function Agents() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const workspace = useStore($activeWorkspace)
  const sessions = useStore($sessions)
  const loading = useStore($sessionsLoading)
  const linkState = useStore($linkState)
  const linkError = useStore($linkError)
  const requests = useStore($requests)
  const [starting, setStarting] = useState<string | null>(null)
  // A tap on another plus while one chat opens must not start a second chat.
  const startingRef = useRef(false)
  const pull = usePull(refreshSessions)
  // The next page loads when the user reaches the end, not at the start: a short list would ask for every page at once.
  const moved = useRef(false)
  // The select mode: a tap marks a row, and one bar deletes the marked rows.
  const selected = useStore($selectedSessions)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [kept, setKept] = useState(0)
  const [problem, setProblem] = useState(false)

  const view = useStore($sessionView)
  const homeView = useStore($homeView)
  const { width } = useWindowDimensions()
  const wide = useWide()
  const pane = useStore($pane)
  const source = useStore($sessionSource)
  const sources = useStore($sessionSources)
  const project = useStore($sessionProject)
  const projects = useStore($projects)
  const [picking, setPicking] = useState<'channel' | 'project' | null>(null)
  const [acting, setActing] = useState<SessionRow | null>(null)
  const bots = useStore($bots)
  const actingBot = acting ? botOfBotChat(acting.title, rowProfile(acting), bots ?? []) : undefined
  const live = useStore($liveSessions)
  const work = useStore($sessionWork)
  const read = useStore($botRead)
  const rooms = useStore($rooms)
  const asking = useStore($asking)
  const summary = useStore($catchUpSummary)
  const openBots = useStore($preferences).openBots
  // The agent whose profile and settings are open.
  const [detail, setDetail] = useState<string | null>(null)
  const detailBot = bots?.find(bot => bot.name === detail)
  // The notification panel, and the count on its bell: requests that wait and routines that failed.
  const [inbox, setInbox] = useState(false)
  const schedules = useStore($schedules)
  const bell = bellCount(requests, schedules)
  // A tap on a notification with no chat to open asks for the panel: `/?inbox=1`.
  const { inbox: asked } = useLocalSearchParams<{ inbox?: string }>()

  // The panel leaves with the screen (see InboxPanel), so the bell is ready again when the user comes back.
  useFocusEffect(useCallback(() => () => setInbox(false), []))

  // iOS shows the panel only from a screen that is on view: it opens once the tab has come in. The ask is read once.
  useFocusEffect(
    useCallback(() => {
      if (!asked) {
        return
      }

      const timer = setTimeout(() => {
        setInbox(true)
        router.setParams({ inbox: undefined })
      }, 350)

      return () => clearTimeout(timer)
    }, [asked])
  )

  const narrowed = Boolean(source || project || view === 'archived')
  // The times ("6m") move on each minute the screen is on view, not each frame.
  const now = useMinute()

  const threads = useMemo(
    () => botThreads({ rows: sessions, bots: bots ?? [], live, work, read, asking, narrowed, view: homeView, now }),
    [sessions, bots, live, work, read, asking, narrowed, homeView, now]
  )

  const saved = workspace ? openBots[workspace.id] : undefined
  const open = useMemo(() => openThreads(saved, threads), [saved, threads])

  const items = useMemo<Item[]>(() => {
    const list: Item[] = homeView.group === 'date' ? dateItems(threads, homeView, now) : agentItems(threads, open)

    if (rooms.length && !narrowed && homeView.group === 'agent') {
      const roomsOpen = open.has(ROOMS_KEY)

      list.push({ kind: 'rooms', key: ROOMS_KEY, rooms, open: roomsOpen })

      if (roomsOpen) {
        list.push(...rooms.map(room => ({ kind: 'room' as const, key: `room:${room.id}`, room })))
      }
    }

    return list
  }, [threads, open, rooms, narrowed, homeView, now])

  // Each time the list shows: the agents and what works may have changed while the user was in a chat.
  useFocusEffect(
    useCallback(() => {
      if (linkState === 'open') {
        void loadBots().catch(() => undefined)
        void refreshLiveSessions()
      }
    }, [linkState])
  )

  // An agent started or stopped: its last words and their time arrive when it stops.
  const lastLive = useRef(live)

  useEffect(() => {
    if (lastLive.current !== live && linkState === 'open') {
      void loadBots().catch(() => undefined)
    }

    lastLive.current = live
  }, [live, linkState])

  /** A new chat. With an agent key: a chat with it. With none: with the default agent of the host. */
  const startChat = useStable(async (key?: string) => {
    if (startingRef.current) {
      return
    }

    startingRef.current = true
    setStarting(key ? `bot:${key}` : 'new')

    try {
      const bot = bots?.find(known => known.name === (key ?? $defaultBot.get()))
      const owner = key ? (bot?.isDefault ? undefined : key) : bot && !bot.isDefault ? bot.name : undefined
      const { storedId } = await createConversation(owner, project?.path ?? undefined)

      openChat({ id: storedId, live: true, profile: owner })
    } catch (error) {
      say(error)
    } finally {
      startingRef.current = false
      setStarting(null)
    }
  })

  const toggle = useStable((key: string) => {
    tap()

    if (workspace) {
      setPreference('openBots', { ...openBots, [workspace.id]: toggledThreads(open, key) })
    }
  })

  const openAgent = useStable((key: string) => router.push({ pathname: '/agent', params: { key } }))

  const onAgentMenu = useStable((key: string, id: string) => {
    const next = chosenView(agentViewFor(homeView, key), id)

    if (next) {
      setHomeView(withAgentView(homeView, key, next))
    } else if (id === 'new') {
      void startChat(key)
    } else if (id === 'all') {
      openAgent(key)
    } else if (id === 'profile') {
      setDetail(key)
    }
  })

  const onHomeMenu = useCallback(
    (id: string) => {
      const next = chosenView(homeView, id)

      if (next) {
        setHomeView(next)
      } else if (id === 'channels') {
        setPicking('channel')
        void loadSessionSources().catch(() => undefined)
      } else if (id === 'projects') {
        setPicking('project')
        void loadProjects().catch(() => undefined)
      } else if (id === 'archived') {
        showSessionView(view === 'archived' ? 'current' : 'archived')
      } else if (id === 'reset') {
        setHomeView(DEFAULT_HOME_VIEW)
        showSessionSource(null)
        showSessionProject(null)
        showSessionView('current')
      }
    },
    [homeView, view]
  )

  // One object for every agent without choices of its own, so its header is not drawn again for nothing.
  const listView = useMemo(() => ({ show: homeView.show, sort: homeView.sort, activity: homeView.activity }), [homeView.show, homeView.sort, homeView.activity])
  const menuItems = useMemo(() => homeMenu(homeView, view === 'archived'), [homeView, view])

  const onOpenChat = useStable((row: SessionRow, title: string) => openChat({ id: row.id, title, profile: rowProfile(row) || undefined }))
  const onActions = useStable((row: SessionRow) => (tap(), setActing(row)))
  const onSelect = useStable((id: string) => (tap(), toggleSelected(id)))
  const onChange = useStable((row: SessionRow, change: Pick<SessionRow, 'pinned' | 'archived'>) => {
    tap()
    void updateSession(row, change).catch(() => undefined)
  })

  const removeSelected = async () => {
    setDeleting(true)

    try {
      setKept(await deleteSelected())
    } catch {
      setProblem(true)
    } finally {
      setDeleting(false)
      setConfirming(false)
    }
  }

  const renderItem = useCallback<ListRenderItem<Item>>(
    ({ item }) => {
      switch (item.kind) {
        case 'agent': {
          const thread = item.thread

          return (
            <AgentHeader
              agentKey={thread.key}
              bot={thread.bot}
              line={threadLine(thread, now)}
              mood={thread.mood}
              needsYou={thread.needsYou}
              onMenu={onAgentMenu}
              onOpen={openAgent}
              onToggle={toggle}
              open={item.open}
              state={thread.state}
              title={thread.title}
              unread={thread.unread}
              view={homeView.agents[thread.key] ?? listView}
            />
          )
        }
        case 'chat':
          return (
            <ChatRow
              agentTitle={homeView.group === 'date' ? item.agent.title : undefined}
              asks={asking.has(item.row.id)}
              inset={homeView.group === 'agent'}
              live={live[item.row.id]}
              onActions={onActions}
              onChange={onChange}
              onOpen={onOpenChat}
              onSelect={onSelect}
              row={item.row}
              selected={selected ? selected.includes(item.row.id) : undefined}
              title={chatTitle(item.row, item.agent.title)}
              work={workWords(work[item.row.id])}
            />
          )
        case 'all':
          return <AllChatsRow agentKey={item.agent.key} onOpen={openAgent} title={item.agent.title} />
        case 'empty':
          return <NoChatsRow title={item.agent.title} />
        case 'day':
          return <DayHeading title={item.title} />
        case 'rooms':
          return <RoomsHeader count={item.rooms.length} onToggle={toggle} open={item.open} />
        case 'room':
          return <RoomRow room={item.room} />
      }
    },
    [asking, homeView, listView, live, now, onActions, onAgentMenu, onChange, onOpenChat, onSelect, openAgent, selected, toggle, work]
  )

  const line = catchUpLine(summary, now)
  const top = insets.top + TOP_BAR

  const header = (
    <View style={styles.header}>
      {linkState !== 'open' ? (
        <View style={[styles.banner, { backgroundColor: t.soft }]}>
          <Text style={[type.label, { color: t.ink }]}>{LINK_LABEL[linkState]}</Text>
          {linkError && linkState !== 'connecting' ? <Text style={[type.small, { color: t.muted }]}>{linkProblem(linkError, hostName(workspace?.baseUrl))}</Text> : null}
        </View>
      ) : null}
      {narrowed ? (
        <Pressable
          accessibilityHint="Shows every chat again"
          accessibilityRole="button"
          onPress={() => onHomeMenu('reset')}
          style={({ pressed }) => [styles.narrowed, { backgroundColor: t.soft }, pressed && styles.pressed]}
        >
          <Feather color={t.muted} name={view === 'archived' ? 'archive' : 'filter'} size={14} />
          <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.ink }]}>
            {[view === 'archived' ? 'Archived' : '', source ? `Channel: ${source}` : '', project ? `Project: ${project.label}` : ''].filter(Boolean).join(' · ')}
          </Text>
          <Feather color={t.muted} name="x" size={14} />
        </Pressable>
      ) : null}
      {line && !narrowed ? <CatchUpRow count={summary.unread + summary.needsYou} line={line} onPress={() => (tap(), router.push('/catch-up'))} /> : null}
    </View>
  )

  return (
    <View style={[styles.split, { backgroundColor: t.bg }]}>
      <View style={[wide ? { width: listPaneWidth(width) } : styles.fill, { backgroundColor: t.bg }]}>
        <FlatList
          ListEmptyComponent={
            // A view that is still loading, for example the archive after its button: not a blank list that looks stuck.
            loading ? (
              <View style={styles.loading}>
                <ActivityIndicator accessibilityLabel="Loading conversations" color={t.muted} />
              </View>
            ) : linkState === 'open' ? (
              <Notice
                detail={narrowed ? (view === 'archived' ? 'Archive a conversation to put it away without deleting it.' : 'Try another filter.') : 'Tap the pencil to start one.'}
                icon={view === 'archived' ? 'archive' : 'message-circle'}
                title={narrowed ? (view === 'archived' ? 'Nothing is archived' : 'No matching conversations') : 'No conversations yet'}
              />
            ) : null
          }
          ListHeaderComponent={header}
          contentContainerStyle={[styles.list, { paddingTop: top }]}
          data={items}
          extraData={selected}
          initialNumToRender={14}
          keyExtractor={item => item.key}
          maxToRenderPerBatch={10}
          onEndReached={() => moved.current && void loadMoreSessions()}
          onEndReachedThreshold={0.5}
          onMomentumScrollBegin={() => {
            moved.current = true
          }}
          onScrollBeginDrag={() => {
            moved.current = true
          }}
          refreshControl={<RefreshControl onRefresh={pull.onRefresh} progressViewOffset={top} refreshing={pull.refreshing} tintColor={t.muted} />}
          removeClippedSubviews
          renderItem={renderItem}
          scrollIndicatorInsets={{ top: TOP_BAR }}
          windowSize={9}
        />
        <ScrollFade edge="top" height={top + space.lg} />
        <ScrollFade edge="bottom" height={TAB_BAR_CLEARANCE} />
        <View style={[styles.topBar, { paddingTop: insets.top }]}>
          <View style={styles.fill}>
            <View style={styles.status}>
              <View style={[styles.statusDot, { backgroundColor: linkState === 'open' ? t.green : t.muted }]} />
              <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.muted }]}>
                {workspace?.label}
              </Text>
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: t.ink }]}>
              Agents
            </Text>
          </View>
          <NativeMenu items={menuItems} onSelect={onHomeMenu} title="View options">
            <GlassButton label="View options">
              <FilterIcon colour={t.ink} />
            </GlassButton>
          </NativeMenu>
          <View>
            <GlassButton icon="bell" label={bell ? `Notifications, ${bell} ${bell === 1 ? 'needs' : 'need'} you` : 'Notifications'} onPress={() => (tap(), setInbox(true))} />
            {bell ? (
              <View pointerEvents="none" style={[styles.badge, { backgroundColor: t.needsYou, borderColor: t.bg }]}>
                <Text style={[styles.badgeText, { color: t.onState }]}>{bell > 9 ? '9+' : bell}</Text>
              </View>
            ) : null}
          </View>
          <GlassButton disabled={linkState !== 'open' || starting === 'new'} icon="edit" label="New chat" onPress={() => void startChat()} primary />
        </View>
        <ProjectSheet active={project?.id ?? null} onClose={() => setPicking(null)} onPick={showSessionProject} projects={projects} visible={picking === 'project'} />
        <ChannelSheet active={source} onClose={() => setPicking(null)} onPick={showSessionSource} sources={sources} visible={picking === 'channel'} />
        {selected ? (
          <View style={[styles.selectBar, { backgroundColor: t.paper, borderColor: t.line }]}>
            <Text style={[type.label, styles.fill, { color: t.ink }]}>
              {problem ? 'Hermes did not delete them. Try again.' : confirming ? `Delete ${selected.length} ${selected.length === 1 ? 'chat' : 'chats'} and all their messages?` : `${selected.length} selected`}
            </Text>
            <Button
              label={confirming ? 'Keep' : 'Cancel'}
              onPress={() => {
                if (confirming) {
                  setConfirming(false)
                } else {
                  $selectedSessions.set(null)
                }
              }}
            />
            <Button busy={deleting} disabled={!selected.length} label="Delete" onPress={() => (setProblem(false), confirming ? void removeSelected() : setConfirming(true))} tone="danger" />
          </View>
        ) : kept ? (
          <Pressable accessibilityRole="button" onPress={() => setKept(0)} style={[styles.selectBar, { backgroundColor: t.paper, borderColor: t.line }]}>
            <Text style={[type.small, styles.fill, { color: t.ink }]}>
              {kept === 1 ? '1 chat was kept: Hermes still works in it.' : `${kept} chats were kept: Hermes still works in them.`}
            </Text>
            <Feather color={t.muted} name="x" size={18} />
          </Pressable>
        ) : null}
        <SessionActionsSheet
          canSelect
          onBranched={storedId => openChat({ id: storedId, profile: (acting && rowProfile(acting)) || undefined })}
          onClose={() => setActing(null)}
          // The host finds the chat of an agent by its title, so the phone must not rename or remove it.
          only={actingBot ? ['branch', 'export-text', 'export'] : undefined}
          row={acting}
          shownTitle={actingBot?.title}
        />
        <InboxPanel onClose={() => setInbox(false)} visible={inbox} />
        {detailBot ? <BotSheet bot={detailBot} onClose={() => setDetail(null)} /> : null}
      </View>
      {wide ? (
        <View style={[styles.fill, styles.pane, { borderLeftColor: t.line }]}>
          {pane ? (
            // A key for each chat: the screen of the chat before is taken down, with its call and its timers.
            <ChatScreen
              embedded={{ onClose: closePane, onOpen: (id, owner) => openChat({ id, profile: owner }) }}
              key={pane.id}
              params={{ id: pane.id, title: pane.title, live: pane.live ? '1' : undefined, profile: pane.profile }}
            />
          ) : (
            <Notice detail="The chat opens here, beside the list." icon="message-circle" title="Choose a chat" />
          )}
        </View>
      ) : null}
    </View>
  )
}

/** The header of the group chats: they have no agent of their own. */
function RoomsHeader({ count, open, onToggle }: { count: number; open: boolean; onToggle: (key: string) => void }) {
  const t = useTheme()

  return (
    <Pressable
      accessibilityLabel="Group chats"
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => onToggle(ROOMS_KEY)}
      style={({ pressed }) => [styles.roomsHead, pressed && styles.pressed]}
    >
      <View style={[styles.roomFace, { backgroundColor: t.soft }]}>
        <Feather color={t.ink} name="users" size={18} />
      </View>
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.roomName, { color: t.ink }]}>
          Group chats
        </Text>
        <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
          {count === 1 ? '1 group chat' : `${count} group chats`}
        </Text>
      </View>
      <Feather color={t.muted} name={open ? 'chevron-down' : 'chevron-right'} size={18} />
    </Pressable>
  )
}

function RoomRow({ room }: { room: Room }) {
  const t = useTheme()
  const message = room.messages[room.messages.length - 1]

  return (
    <Pressable
      accessibilityLabel={`Group chat: ${room.name}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/room', params: { id: room.id } })}
      style={({ pressed }) => [styles.room, pressed && { backgroundColor: t.soft }]}
    >
      <View style={styles.roomTop}>
        <Text numberOfLines={1} style={[styles.roomTitle, { color: t.ink }]}>
          {room.name}
        </Text>
        {message ? <Text style={[type.small, { color: t.muted }]}>{relativeTime(message.at / 1000)}</Text> : null}
      </View>
      <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
        {message ? previewLine(messageWords(message.text)) : `${room.members.length} agents`}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  selectBar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: TAB_BAR_CLEARANCE - space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth
  },
  fill: { flex: 1 },
  loading: { paddingTop: space.xxl, alignItems: 'center' },
  split: { flex: 1, flexDirection: 'row' },
  pane: { borderLeftWidth: StyleSheet.hairlineWidth },
  list: { paddingBottom: TAB_BAR_CLEARANCE, flexGrow: 1, maxWidth: 760, width: '100%', alignSelf: 'center' },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingHorizontal: space.lg, height: undefined, minHeight: TOP_BAR },
  header: { paddingTop: space.sm, gap: space.sm },
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  pressed: { opacity: 0.6 },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  banner: { marginHorizontal: space.lg, padding: space.md, borderRadius: radius.md, gap: 2 },
  narrowed: { marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, minHeight: 36, borderRadius: radius.pill },
  roomsHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg },
  roomFace: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  roomName: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  room: { paddingVertical: 9, paddingLeft: space.lg + 38 + space.md, paddingRight: space.lg, gap: 2 },
  roomTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  roomTitle: { flex: 1, fontSize: 15 }
})
