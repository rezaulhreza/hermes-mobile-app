import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
// The plain swipeable, not the Reanimated one: with a hundred rows that one cost 2 MB a row.
import Swipeable from 'react-native-gesture-handler/Swipeable'
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'

import { BotFace } from '@/components/bot-face'
import { BotAvatar, BotSheet } from '@/components/bot-sheet'
import { BotThread, Chevron, FoldRow, HEAD_FACE, HeadButton, UnreadCount } from '@/components/bot-thread'
import { ChannelSheet, FilterButton, ProfileSheet, ProjectSheet } from '@/components/channel-filter'
import { InboxPanel } from '@/components/inbox-panel'
import { SessionActionsSheet } from '@/components/session-actions'
import { Button, type IconName, Notice } from '@/components/ui'
import { WorkingMark } from '@/components/working-mark'
import { messageWords } from '@/core/attachments'
import { defaultLook } from '@/core/avatars'
import { type Bot, botOfBotChat, type Room } from '@/core/bots'
import { faultWords, previewLine, relativeTime } from '@/core/format'
import { BOT_STATE_LABEL, botThreads, type BotThread as Thread, moreWords, openThreads, shownChats, THREAD_FIRST, THREAD_STEP, threadLine, toggledThreads } from '@/core/home'
import { bellCount } from '@/core/inbox'
import { listPaneWidth } from '@/core/layout'
import { channel, filterSessions, type LiveState, rowProfile, type SearchHit, sessionLine, type SessionRow as Row, sessionTitle, snippetParts, workWords } from '@/core/sessions'
import { linkProblem } from '@/core/workspaces'
import { tap } from '@/native/haptics'
import { $botRead, $bots, $defaultBot, $rooms, loadBots } from '@/store/bots'
import { createConversation, openBotChat } from '@/store/chat'
import { $schedules } from '@/store/cron'
import { $linkError, $linkState, type LinkState } from '@/store/link'
import { $pane, closePane, openChat, useWide } from '@/store/pane'
import { $preferences, setPreference } from '@/store/preferences'
import { $requests } from '@/store/requests'
import {
  $liveSessions,
  $projects,
  $selectedSessions,
  $sessionHits,
  $sessionProfile,
  $sessionProject,
  $sessionQuery,
  $sessions,
  $sessionsLoading,
  $sessionsMore,
  $sessionSource,
  $sessionSources,
  $sessionTotals,
  $sessionView,
  $sessionWork,
  deleteSelected,
  loadMoreSessions,
  loadProjects,
  loadSessionSources,
  refreshLiveSessions,
  refreshSessions,
  showSessionProfile,
  showSessionProject,
  showSessionSource,
  showSessionView,
  toggleSelected,
  updateSession
} from '@/store/sessions'
import { $activeWorkspace } from '@/store/workspaces'
import { type Palette, radius, space, TOUCH, type } from '@/theme/tokens'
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

/** The open state of the group of group chats is saved with the bots, under a key no profile can have. */
const ROOMS_KEY = '#rooms'

type Item = { kind: 'bot'; thread: Thread } | { kind: 'rooms'; rooms: Room[] }

const say = (error: unknown) => Alert.alert('That did not work', faultWords(error))

export default function Chats() {
  const t = useTheme()
  const workspace = useStore($activeWorkspace)
  const sessions = useStore($sessions)
  const loading = useStore($sessionsLoading)
  const linkState = useStore($linkState)
  const linkError = useStore($linkError)
  const requests = useStore($requests)
  const query = useStore($sessionQuery)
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

  const view = useStore($sessionView)
  const { width } = useWindowDimensions()
  const wide = useWide()
  const pane = useStore($pane)
  const source = useStore($sessionSource)
  const [acting, setActing] = useState<Row | null>(null)

  // The backend filters by source.
  const sources = useStore($sessionSources)
  const [picking, setPicking] = useState(false)
  // Each bot is a profile with its own conversations. The list shows every profile, or one.
  const profile = useStore($sessionProfile)
  const bots = useStore($bots)
  const shownBot = bots?.find(bot => bot.name === profile)
  const [choosingProfile, setChoosingProfile] = useState(false)
  const actingBot = acting ? botOfBotChat(acting.title, rowProfile(acting), bots ?? []) : undefined
  // A project is a folder of the host. Its chats show alone, and a new chat works in that folder.
  const project = useStore($sessionProject)
  const projects = useStore($projects)
  const [choosingProject, setChoosingProject] = useState(false)
  const crowded = Boolean(project)
  const hits = useStore($sessionHits)
  const live = useStore($liveSessions)
  const totals = useStore($sessionTotals)
  const work = useStore($sessionWork)
  const read = useStore($botRead)
  const rooms = useStore($rooms)
  const openBots = useStore($preferences).openBots
  // The bot whose details are open, from a long press on its header.
  const [detail, setDetail] = useState<string | null>(null)
  const detailBot = bots?.find(bot => bot.name === detail)
  // How many chats each open bot shows, past the first few.
  const [shown, setShown] = useState<Record<string, number>>({})
  // The search field and the filters show under the header after a tap on the search button.
  const [finding, setFinding] = useState(false)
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

  const searching = Boolean(query.trim())
  const narrowed = Boolean(searching || source || project || view === 'archived')
  const findingShown = finding || narrowed || Boolean(profile)

  const threads = useMemo(() => {
    const rows = filterSessions(sessions, query, source)
    // The matches in messages join the matches in titles. A conversation shows once.
    const known = new Set(rows.map(row => row.id))
    const found = hits.filter(hit => !known.has(hit.id) && known.add(hit.id))

    return botThreads({ rows: [...rows, ...found], bots: bots ?? [], live, work, read, narrowed, only: profile, totals })
  }, [sessions, query, source, hits, bots, live, work, read, narrowed, profile, totals])

  const saved = workspace ? openBots[workspace.id] : undefined
  const open = useMemo(() => openThreads(saved, threads, searching), [saved, threads, searching])
  const toggle = (key: string) => {
    tap()

    if (workspace) {
      setPreference('openBots', { ...openBots, [workspace.id]: toggledThreads(open, key) })
    }
  }

  const items = useMemo<Item[]>(
    () => [...threads.map(thread => ({ kind: 'bot' as const, thread })), ...(rooms.length && !narrowed && !profile ? [{ kind: 'rooms' as const, rooms }] : [])],
    [threads, rooms, narrowed, profile]
  )

  // Each time the list shows: the bots and what works may have changed while the user was in a chat.
  useFocusEffect(
    useCallback(() => {
      if (linkState === 'open') {
        void loadBots().catch(() => undefined)
        void refreshLiveSessions()
      }
    }, [linkState])
  )

  // A bot started or stopped: its last words and their time arrive when it stops.
  const lastLive = useRef(live)

  useEffect(() => {
    if (lastLive.current !== live && linkState === 'open') {
      void loadBots().catch(() => undefined)
    }

    lastLive.current = live
  }, [live, linkState])

  /** A new chat. With a bot: a chat with it. With none: with the bot the list shows, or the default bot of the host. */
  const startChat = async (with_?: { bot?: Bot; key: string }) => {
    if (startingRef.current) {
      return
    }

    startingRef.current = true
    // Only the button that was tapped shows the busy state; the other plus buttons stay still.
    setStarting(with_ ? `bot:${with_.key}` : 'new')

    try {
      const start = with_ ? with_.bot : (shownBot ?? bots?.find(bot => bot.name === $defaultBot.get()))
      const owner = with_ && !with_.bot ? with_.key : start && !start.isDefault ? start.name : undefined
      const { storedId } = await createConversation(owner, project?.path ?? undefined)

      openChat({ id: storedId, live: true, profile: owner })
    } catch (error) {
      say(error)
    } finally {
      startingRef.current = false
      setStarting(null)
    }
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.fill}>
          <View style={styles.status}>
            <View style={[styles.statusDot, { backgroundColor: linkState === 'open' ? t.green : t.muted }]} />
            <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.muted }]}>
              {workspace?.label}
            </Text>
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: t.ink }]}>
            Chats
          </Text>
        </View>
        <RoundButton icon="search" label={findingShown ? 'Hide the search' : 'Search conversations'} on={findingShown} onPress={() => setFinding(!finding)} t={t} />
        <RoundButton
          badge={bell}
          icon="bell"
          label={bell ? `Notifications, ${bell} ${bell === 1 ? 'needs' : 'need'} you` : 'Notifications'}
          on={inbox}
          onPress={() => (tap(), setInbox(true))}
          t={t}
        />
        <RoundButton disabled={linkState !== 'open' || starting === 'new'} icon="plus" inverse label="New chat" onPress={() => void startChat()} t={t} />
      </View>

      {linkState !== 'open' ? (
        <View style={[styles.banner, { backgroundColor: t.soft }]}>
          <Text style={[type.label, { color: t.ink }]}>{LINK_LABEL[linkState]}</Text>
          {linkError && linkState !== 'connecting' ? <Text style={[type.small, { color: t.muted }]}>{linkProblem(linkError)}</Text> : null}
        </View>
      ) : null}


      {findingShown ? (
        <Animated.View entering={FadeInUp.duration(220)} exiting={FadeOutUp.duration(160)} style={styles.finding}>
          <View style={[styles.search, { backgroundColor: t.soft }]}>
            <Feather color={t.muted} name="search" size={18} />
            <TextInput
              accessibilityLabel="Search conversations"
              autoCorrect={false}
              autoFocus={finding && !narrowed}
              onChangeText={text => $sessionQuery.set(text)}
              placeholder="Search conversations"
              placeholderTextColor={t.muted}
              style={[styles.fill, type.body, { color: t.ink }]}
              value={query}
            />
          </View>

          <View style={styles.filters}>
            {/* A filter that is set shows its name. With three names the row is too short, so an unset filter is then only its icon. */}
            <FilterButton
              compact={!source && crowded}
              icon={source ? channel(source).icon : 'message-circle'}
              label={source ? channel(source).label : 'Channels'}
              on={Boolean(source)}
              onPress={() => {
                setPicking(true)
                void loadSessionSources().catch(() => undefined)
              }}
              opens
            />
            <FilterButton compact={!profile && crowded} icon="users" label={shownBot?.title ?? 'Profiles'} on={Boolean(profile)} onPress={() => setChoosingProfile(true)} opens />
            <FilterButton
              compact={!project}
              icon="folder"
              label={project?.label ?? 'Projects'}
              on={Boolean(project)}
              onPress={() => {
                setChoosingProject(true)
                void loadProjects().catch(() => undefined)
              }}
            />
            <FilterButton compact icon="archive" label="Archived" on={view === 'archived'} onPress={() => showSessionView(view === 'archived' ? 'current' : 'archived')} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  )

  const renderThread = (thread: Thread) => {
    const isOpen = open.has(thread.key)
    const rows = isOpen ? shownChats(thread, shown[thread.key] ?? THREAD_FIRST, live) : []
    const more = moreWords(thread, rows.length)
    const label = thread.state ? BOT_STATE_LABEL[thread.state] : ''

    return (
      <BotThread
        head={progress => (
          <View style={styles.headRow}>
            <Pressable
              accessibilityHint={thread.bot ? 'Opens or shuts its chats. Hold for the details of the bot.' : 'Opens or shuts its chats.'}
              accessibilityLabel={[thread.title, label, thread.unread ? `${thread.unread} unread` : ''].filter(Boolean).join(', ')}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              delayLongPress={350}
              onLongPress={thread.bot ? () => (tap(), setDetail(thread.key)) : undefined}
              onPress={() => toggle(thread.key)}
              style={({ pressed }) => [styles.headPress, pressed && styles.pressed]}
            >
              {thread.bot ? <BotAvatar bot={thread.bot} mood={thread.mood} size={HEAD_FACE} t={t} /> : <BotFace look={defaultLook(thread.key)} mood={thread.mood} size={HEAD_FACE} />}
              <View style={styles.fill}>
                <View style={styles.nameRow}>
                  <Text numberOfLines={1} style={[styles.botName, { color: t.ink }]}>
                    {thread.title}
                  </Text>
                  {label ? <Text style={[styles.state, { color: thread.state === 'waiting' ? t.red : t.accent }]}>{label}</Text> : null}
                </View>
                <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                  {threadLine(thread, isOpen)}
                </Text>
              </View>
              {thread.unread ? <UnreadCount count={thread.unread} t={t} /> : null}
              <Chevron colour={t.muted} progress={progress} />
            </Pressable>
            <HeadButton disabled={linkState !== 'open' || starting === `bot:${thread.key}`} icon="plus" label={`New chat with ${thread.title}`} onPress={() => void startChat({ bot: thread.bot, key: thread.key })} />
          </View>
        )}
        live={thread.state === 'working' || thread.state === 'replying'}
        open={isOpen}
      >
        {rows.map((row, index) => (
          <FoldRow index={index} key={row.id}>
            <ChatRow
              botChat={botOfBotChat(row.title, rowProfile(row), bots ?? [])}
              live={live[row.id]}
              onActions={() => setActing(row)}
              row={row}
              selected={selected ? selected.includes(row.id) : undefined}
              work={workWords(work[row.id])}
            />
          </FoldRow>
        ))}
        {more ? (
          <FoldRow index={rows.length}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const next = rows.length + THREAD_STEP

                setShown(current => ({ ...current, [thread.key]: next }))

                // The rows past the first page arrive as the user opens them.
                if (next >= thread.chats.length && $sessionsMore.get()) {
                  void loadMoreSessions()
                }
              }}
              style={styles.more}
            >
              <Text style={[type.small, styles.moreText, { color: t.accent }]}>{more}</Text>
            </Pressable>
          </FoldRow>
        ) : null}
        {!thread.chats.length ? (
          <FoldRow index={0}>
            <Text style={[type.small, styles.more, { color: t.muted }]}>Tap + to start a chat with {thread.title}.</Text>
          </FoldRow>
        ) : null}
      </BotThread>
    )
  }

  const renderRooms = (list: Room[]) => {
    const isOpen = open.has(ROOMS_KEY)

    return (
      <BotThread
        head={progress => (
          <View style={styles.headRow}>
            <Pressable
              accessibilityLabel="Group chats"
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => toggle(ROOMS_KEY)}
              style={({ pressed }) => [styles.headPress, pressed && styles.pressed]}
            >
              <View style={[styles.roomFace, { backgroundColor: t.accentBg }]}>
                <Feather color={t.accent} name="users" size={18} />
              </View>
              <View style={styles.fill}>
                <Text numberOfLines={1} style={[styles.botName, { color: t.ink }]}>
                  Group chats
                </Text>
                <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                  {list.length === 1 ? '1 group chat' : `${list.length} group chats`}
                </Text>
              </View>
              <Chevron colour={t.muted} progress={progress} />
            </Pressable>
          </View>
        )}
        live={false}
        open={isOpen}
      >
        {list.map((room, index) => {
          const message = room.messages[room.messages.length - 1]

          return (
            <FoldRow index={index} key={room.id}>
              <Pressable
                accessibilityLabel={`Group chat: ${room.name}`}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/room', params: { id: room.id } })}
                style={({ pressed }) => [styles.chat, pressed && { backgroundColor: t.soft }]}
              >
                <View style={styles.chatTop}>
                  <Text numberOfLines={1} style={[styles.chatTitle, { color: t.ink }]}>
                    {room.name}
                  </Text>
                  {message ? <Text style={[type.small, { color: t.muted }]}>{relativeTime(message.at / 1000)}</Text> : null}
                </View>
                <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                  {message ? previewLine(messageWords(message.text)) : `${room.members.length} bots`}
                </Text>
              </Pressable>
            </FoldRow>
          )
        })}
      </BotThread>
    )
  }

  return (
    <View style={[styles.split, { backgroundColor: t.bg }]}>
      <SafeAreaView edges={wide ? ['top', 'left'] : ['top']} style={[wide ? { width: listPaneWidth(width) } : styles.fill, { backgroundColor: t.bg }]}>
        <FlatList
          automaticallyAdjustKeyboardInsets
          ListEmptyComponent={
            // A view that is still loading, for example the archive after its button: not a blank list that looks stuck.
            loading ? (
              <View style={styles.loading}>
                <ActivityIndicator accessibilityLabel="Loading conversations" color={t.muted} />
              </View>
            ) : linkState === 'open' ? (
              <Notice
                detail={narrowed ? (view === 'archived' && !searching ? 'Archive a conversation to put it away without deleting it.' : 'Try other words or another filter.') : 'Tap + to start one.'}
                icon={view === 'archived' ? 'archive' : 'message-circle'}
                title={narrowed ? (view === 'archived' && !searching ? 'Nothing is archived' : 'No matching conversations') : 'No conversations yet'}
              />
            ) : null
          }
          ListFooterComponent={items.length ? <View style={[styles.end, { borderTopColor: t.line }]} /> : null}
          ListHeaderComponent={header}
          contentContainerStyle={styles.list}
          data={items}
          initialNumToRender={8}
          keyExtractor={item => (item.kind === 'bot' ? `bot:${item.thread.key}` : ROOMS_KEY)}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          maxToRenderPerBatch={6}
          onEndReached={() => moved.current && void loadMoreSessions()}
          onEndReachedThreshold={0.5}
          onMomentumScrollBegin={() => {
            moved.current = true
          }}
          onScrollBeginDrag={() => {
            moved.current = true
          }}
          refreshControl={<RefreshControl onRefresh={pull.onRefresh} refreshing={pull.refreshing} tintColor={t.muted} />}
          renderItem={({ item }) => (item.kind === 'bot' ? renderThread(item.thread) : renderRooms(item.rooms))}
          // A few screens of bots are drawn, not the whole list.
          windowSize={7}
        />
        <ProfileSheet active={profile} bots={bots ?? []} onClose={() => setChoosingProfile(false)} onPick={showSessionProfile} visible={choosingProfile} />
        <ProjectSheet active={project?.id ?? null} onClose={() => setChoosingProject(false)} onPick={showSessionProject} projects={projects} visible={choosingProject} />
        <ChannelSheet active={source} onClose={() => setPicking(false)} onPick={showSessionSource} sources={sources} visible={picking} />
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
          // The host finds the chat of a bot by its title, so the phone must not rename or remove it.
          only={actingBot ? ['branch', 'export-text', 'export'] : undefined}
          row={acting}
          shownTitle={actingBot?.title}
        />
        <InboxPanel onClose={() => setInbox(false)} visible={inbox} />
        {detailBot ? <BotSheet bot={detailBot} onClose={() => setDetail(null)} onTalk={() => (setDetail(null), void openBotChat(detailBot).catch(say))} /> : null}
      </SafeAreaView>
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

/** A round button of the header. `inverse` is the strong one (a new chat); `on` marks a panel that is open. */
function RoundButton({ icon, label, onPress, t, inverse, on, disabled, badge }: { icon: IconName; label: string; onPress: () => void; t: Palette; inverse?: boolean; on?: boolean; disabled?: boolean; badge?: number }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded: on }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: inverse ? t.inverse : on ? t.ink : t.soft }, (pressed || disabled) && styles.pressed]}
    >
      <Feather color={inverse ? t.onInverse : on ? t.bg : t.ink} name={icon} size={inverse ? 20 : 19} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: t.inverse, borderColor: t.bg }]}>
          <Text style={[styles.badgeText, { color: t.onInverse }]}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

/**
 * One chat under its bot. `botChat` is the bot when the row is that bot's
 * own long chat. `live` says that Hermes works in the conversation now, or
 * that it waits for the user.
 */
function ChatRow({
  row,
  botChat,
  live,
  work,
  onActions,
  selected
}: {
  row: Row
  botChat?: Bot
  live?: LiveState
  /** What still runs for it with no one watching: "2 helpers at work". Empty: nothing. */
  work?: string
  onActions: () => void
  selected?: boolean
}) {
  const t = useTheme()
  const snippet = (row as SearchHit).snippet
  const line = sessionLine(row)
  // The host titles the one long chat of every bot "Bot Chat": a person reads it as the bot's own chat.
  const title = botChat ? `Chat with ${botChat.title}` : sessionTitle(row)
  const at = row.last_active ?? row.started_at

  const swipe = useRef<Swipeable>(null)
  // The same two actions as the sheet of a long press, one swipe away. The list shows the change at once.
  const act = (change: Pick<Row, 'pinned' | 'archived'>) => {
    tap()
    swipe.current?.close()
    void updateSession(row, change).catch(() => undefined)
  }

  return (
    <Swipeable
      friction={2}
      overshootRight={false}
      ref={swipe}
      renderRightActions={() => (
        <View style={styles.swipe}>
          <Pressable
            accessibilityLabel={row.pinned ? `Unpin ${title}` : `Pin ${title}`}
            accessibilityRole="button"
            onPress={() => act({ pinned: !row.pinned })}
            style={[styles.swipeAction, { backgroundColor: t.soft }]}
          >
            <Feather color={t.ink} name="bookmark" size={20} />
            <Text style={[type.small, { color: t.ink }]}>{row.pinned ? 'Unpin' : 'Pin'}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel={row.archived ? `Move ${title} back` : `Archive ${title}`}
            accessibilityRole="button"
            onPress={() => act({ archived: !row.archived })}
            style={[styles.swipeAction, { backgroundColor: t.accentBg }]}
          >
            <Feather color={t.accent} name="archive" size={20} />
            <Text style={[type.small, { color: t.accent }]}>{row.archived ? 'Move back' : 'Archive'}</Text>
          </Pressable>
        </View>
      )}
      rightThreshold={40}
    >
      <Pressable
        accessibilityHint="Hold or swipe left for more actions"
        accessibilityLabel={[title, live ? (live === 'waiting' ? 'needs you' : 'Hermes works') : '', row.unread ? 'unread' : ''].filter(Boolean).join(', ')}
        accessibilityRole="button"
        delayLongPress={350}
        onLongPress={() => (tap(), selected === undefined ? onActions() : toggleSelected(row.id))}
        onPress={() => (selected !== undefined ? toggleSelected(row.id) : openChat({ id: row.id, title, profile: rowProfile(row) || undefined }))}
        // The row hides the actions under it until it slides, so it needs a colour of its own.
        style={({ pressed }) => [styles.chat, styles.chatRow, { backgroundColor: pressed ? t.soft : t.bg }]}
      >
        {selected === undefined ? null : <Feather accessibilityLabel={selected ? 'Selected' : 'Not selected'} color={selected ? t.accent : t.muted} name={selected ? 'check-circle' : 'circle'} size={20} />}
        <View style={styles.fill}>
          <View style={styles.chatTop}>
            <Text numberOfLines={1} style={[styles.chatTitle, { color: t.ink }, row.unread && styles.unread]}>
              {title}
            </Text>
            {row.pinned ? <Feather color={t.muted} name="bookmark" size={12} /> : null}
            {row.source ? <Feather accessibilityLabel={channel(row.source).label} color={t.muted} name={channel(row.source).icon} size={12} /> : null}
            {live === 'working' ? (
              // A turn runs now: the mark of the chat screen stands where the time was.
              <WorkingMark />
            ) : live ? (
              <View style={[styles.chip, { backgroundColor: t.inverse }]}>
                <Text style={[styles.chipText, { color: t.onInverse }]}>Needs you</Text>
              </View>
            ) : (
              <Text style={[type.small, { color: t.muted }]}>{at ? relativeTime(at) : ''}</Text>
            )}
          </View>
          {snippet ? (
            // A match in a message: the words around it, with the match in strong ink.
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
          ) : line ? (
            <Text numberOfLines={1} style={[type.small, styles.line, { color: t.muted }]}>
              {line}
            </Text>
          ) : null}
          {work ? (
            <Text numberOfLines={1} style={[type.small, { color: t.ink }]}>
              {work}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Swipeable>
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
  swipe: { flexDirection: 'row' },
  swipeAction: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 4 },
  fill: { flex: 1 },
  loading: { paddingTop: space.xxl, alignItems: 'center' },
  split: { flex: 1, flexDirection: 'row' },
  pane: { borderLeftWidth: StyleSheet.hairlineWidth },
  list: { paddingBottom: TAB_BAR_CLEARANCE, flexGrow: 1, maxWidth: 760, width: '100%', alignSelf: 'center' },
  header: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md, gap: space.md },
  topRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm + 2 },
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  round: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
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
  banner: { padding: space.md, borderRadius: radius.md, gap: 2 },
  needs: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  count: { minWidth: 32, height: 32, paddingHorizontal: space.sm, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  finding: { gap: space.md },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOUCH, paddingHorizontal: space.md, borderRadius: radius.md },
  filters: { flexDirection: 'row', gap: space.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  headPress: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  botName: { flexShrink: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  state: { fontSize: 12, fontWeight: '600' },
  roomFace: { width: HEAD_FACE, height: HEAD_FACE, borderRadius: HEAD_FACE / 2, alignItems: 'center', justifyContent: 'center' },
  chat: { paddingVertical: 9, gap: 2 },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chatTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chatTitle: { flex: 1, fontSize: 15, fontWeight: '400' },
  unread: { fontWeight: '600' },
  line: { lineHeight: 18 },
  chip: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill },
  chipText: { fontSize: 12, fontWeight: '700' },
  more: { minHeight: 36, justifyContent: 'center' },
  moreText: { fontWeight: '600' },
  end: { borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: space.lg }
})
