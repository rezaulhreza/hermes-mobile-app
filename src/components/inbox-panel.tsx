import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { defaultLook } from '@/core/avatars'
import type { FaceMood } from '@/core/face'
import {
  failedItems,
  finishedItems,
  INBOX_FILTERS,
  inboxCounts,
  type InboxFilter,
  type InboxItem,
  inboxShows,
  requestKindWords,
  requestProfile,
  runningItems
} from '@/core/inbox'
import type { AgentRequest } from '@/core/requests'
import { tap } from '@/native/haptics'
import { $bots } from '@/store/bots'
import { $conversations } from '@/store/chat'
import { $schedules } from '@/store/cron'
import { $finished, clearFinished } from '@/store/inbox'
import { openChat } from '@/store/pane'
import { $requests, answerRequest } from '@/store/requests'
import { $liveSessions, $sessions, $sessionWork } from '@/store/sessions'
import { type Palette, radius, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { BotFace } from './bot-face'
import { BotAvatar } from './bot-sheet'
import { RequestCard } from './request-card'
import { Sweep } from './sweep'

const DROP = { damping: 30, stiffness: 260, mass: 1 }

/**
 * The notification panel: it drops from the top of the Chats home. What
 * needs the user first (requests, answered in place, and failed routines),
 * then what runs now, then the bots that finished.
 */
export function InboxPanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const reduce = useReducedMotion()
  const sheetHeight = Math.min(height - 72, 820)
  // The modal stays up while the panel rises away, then leaves.
  const [mounted, setMounted] = useState(visible)
  const [wasVisible, setWasVisible] = useState(visible)
  const drop = useSharedValue(0)
  const drag = useSharedValue(0)

  if (visible !== wasVisible) {
    setWasVisible(visible)

    if (visible) {
      setMounted(true)
    }
  }

  // A drag up on the handle closes the panel, as a pull on a blind.
  const pull = Gesture.Pan()
    .onUpdate(event => {
      drag.value = event.translationY
    })
    .onEnd(event => {
      if (event.translationY < -80 || event.velocityY < -600) {
        scheduleOnRN(onClose)
      } else {
        drag.value = withSpring(0, DROP)
      }
    })

  useEffect(() => {
    if (visible) {
      drag.value = 0
      drop.value = withSpring(1, DROP)

      return
    }

    drop.value = withTiming(0, { duration: reduce ? 0 : 260, easing: Easing.in(Easing.cubic) }, done => {
      if (done) {
        scheduleOnRN(setMounted, false)
      }
    })
  }, [visible, drop, drag, reduce])

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - drop.value) * -sheetHeight * 1.04 + Math.min(0, drag.value) }] }))
  const scrim = useAnimatedStyle(() => ({ opacity: drop.value }))

  // A screen that loses the focus is frozen: a panel still drawn on it would stay over the next screen.
  // So the panel leaves at once, with no motion, when the user goes elsewhere.
  useFocusEffect(useCallback(() => () => setMounted(false), []))

  /** Close at once, then go: the frozen home must not keep the panel up over the chat. */
  const leave = (go: () => void) => {
    setMounted(false)
    onClose()
    setTimeout(go, 60)
  }

  if (!mounted) {
    return null
  }

  return (
    <Modal animationType="none" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]}>
          <Pressable accessibilityLabel="Close the notifications" accessibilityRole="button" onPress={onClose} style={styles.fill} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={[styles.sheet, { height: sheetHeight, backgroundColor: t.bg, paddingTop: insets.top + space.md }, sheet]}>
          <Panel leave={leave} onClose={onClose} t={t} />
          <GestureDetector gesture={pull}>
            <View accessibilityElementsHidden style={styles.handleZone}>
              <View style={[styles.handle, { backgroundColor: t.line }]} />
            </View>
          </GestureDetector>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  )
}

function Panel({ onClose, leave, t }: { onClose: () => void; leave: (go: () => void) => void; t: Palette }) {
  const requests = useStore($requests)
  const schedules = useStore($schedules)
  const rows = useStore($sessions)
  const known = useStore($bots)
  const bots = useMemo(() => known ?? [], [known])
  const live = useStore($liveSessions)
  const work = useStore($sessionWork)
  const finished = useStore($finished)
  const conversations = useStore($conversations)
  const [filter, setFilter] = useState<InboxFilter>('all')
  const main = bots.find(bot => bot.isDefault)?.name ?? 'default'

  const failed = useMemo(() => failedItems(schedules), [schedules])
  const running = useMemo(() => runningItems({ rows, bots, live, work, schedules }), [rows, bots, live, work, schedules])
  const done = useMemo(() => finishedItems(finished, bots), [finished, bots])
  const counts = inboxCounts(requests.length, failed.length, running.length, done.length)
  const shows = inboxShows(filter)
  const owners = useMemo(() => Object.values(conversations).map(item => ({ sessionId: item.sessionId, storedId: item.storedId, profile: item.profile })), [conversations])

  const go = (item: InboxItem) => {
    const target = item.target

    tap()
    leave(() =>
      'routine' in target
        ? router.push({ pathname: '/routine', params: { id: target.routine.id, profile: target.routine.profile } })
        : openChat({ id: target.chat.id, title: target.chat.title, profile: target.chat.profile })
    )
  }

  let section = 0
  const enter = () => FadeInDown.delay(120 + section++ * 70).duration(320)

  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={[styles.title, { color: t.ink }]}>
          Notifications
        </Text>
        {done.length ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={clearFinished} style={styles.clear}>
            <Text style={[type.label, { color: t.accent }]}>Clear earlier</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.round, { backgroundColor: t.soft }, pressed && styles.pressed]}>
          <Feather color={t.ink} name="x" size={18} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.chips} horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
        {INBOX_FILTERS.map(chip => {
          const on = chip.id === filter

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              key={chip.id}
              onPress={() => (tap(), setFilter(chip.id))}
              style={({ pressed }) => [styles.chip, on ? { backgroundColor: t.ink } : { backgroundColor: t.paper, borderColor: t.line, borderWidth: StyleSheet.hairlineWidth }, pressed && styles.pressed]}
            >
              <Text style={[styles.chipText, { color: on ? t.bg : t.ink }]}>{chip.label}</Text>
              <Text style={[styles.chipCount, { color: on ? t.bg : t.ink }]}>{counts[chip.id]}</Text>
            </Pressable>
          )
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.content} key={filter}>
        {shows.need ? (
          <Animated.View entering={enter()} layout={LinearTransition}>
            <Text style={[styles.label, { color: t.muted }]}>Needs you</Text>
            {requests.map(request => (
              <RequestItem key={request.id} profile={requestProfile(request, owners, rows, main)} request={request} t={t} />
            ))}
            {!requests.length ? (
              <Animated.View entering={FadeInDown.duration(260)} style={[styles.calm, { backgroundColor: t.accentBg }]}>
                <Feather color={t.accent} name="check" size={18} />
                <Text style={[type.label, styles.fill, { color: t.accent }]}>Nothing needs you. Your bots carry on.</Text>
              </Animated.View>
            ) : null}
          </Animated.View>
        ) : null}

        {shows.failed && failed.length ? <Group enter={enter()} items={failed} label="Routine failed" onPress={go} t={t} /> : null}
        {shows.running && running.length ? <Group enter={enter()} items={running} label="Running now" onPress={go} t={t} /> : null}
        {shows.done && done.length ? <Group enter={enter()} items={done} label="Earlier" onPress={go} t={t} /> : null}

        {!shows.need && !(shows.running && running.length) && !(shows.done && done.length) ? (
          <Text style={[type.small, styles.empty, { color: t.muted }]}>{filter === 'running' ? 'Nothing runs now.' : 'No bot finished while you were here.'}</Text>
        ) : null}
      </ScrollView>
    </View>
  )
}

/** One request, answered in place. When it is answered it folds away and the cards under it close the gap. */
function RequestItem({ request, profile, t }: { request: AgentRequest; profile: string | null; t: Palette }) {
  const bot = useStore($bots)?.find(known => known.name === profile)
  const name = bot?.title ?? (profile ? profile.charAt(0).toUpperCase() + profile.slice(1) : 'A bot')

  return (
    <Animated.View exiting={FadeOutUp.duration(220)} layout={LinearTransition.springify().damping(24)} style={styles.request}>
      <View style={styles.requestHead}>
        {bot ? <BotAvatar bot={bot} size={22} t={t} /> : profile ? <BotFace look={defaultLook(profile)} size={22} /> : <Feather color={t.muted} name="shield" size={16} />}
        <Text numberOfLines={1} style={[type.small, styles.fill, { color: t.muted }]}>
          <Text style={{ color: t.ink, fontWeight: '600' }}>{name}</Text> {requestKindWords(request)}
        </Text>
      </View>
      <RequestCard onAnswer={answer => (tap(), answerRequest(request.id, answer))} request={request} />
    </Animated.View>
  )
}

function Group({ label, items, onPress, t, enter }: { label: string; items: InboxItem[]; onPress: (item: InboxItem) => void; t: Palette; enter: ReturnType<typeof FadeInDown.delay> }) {
  return (
    <Animated.View entering={enter} layout={LinearTransition}>
      <Text style={[styles.label, { color: t.muted }]}>{label}</Text>
      <View style={[styles.list, { backgroundColor: t.paper, borderColor: t.line }]}>
        {items.map((item, index) => (
          <Pressable
            accessibilityHint={'routine' in item.target ? 'Opens the routine' : 'Opens the chat'}
            accessibilityLabel={`${item.title}. ${item.line}`}
            accessibilityRole="button"
            key={item.id}
            onPress={() => onPress(item)}
            style={({ pressed }) => [styles.item, index > 0 && { borderTopColor: t.soft, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <ItemMark item={item} t={t} />
            <View style={styles.fill}>
              <View style={styles.itemTop}>
                <Text numberOfLines={1} style={[styles.itemTitle, { color: t.ink }]}>
                  {item.title}
                </Text>
                <Text style={[type.small, { color: t.muted }]}>{item.when}</Text>
              </View>
              <Text numberOfLines={2} style={[type.small, styles.itemLine, { color: item.tone === 'failed' ? t.red : t.muted }]}>
                {item.line}
              </Text>
              {item.tone === 'running' ? <Sweep t={t} /> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  )
}

/** A failed routine has a warning sign. Work in flight and finished work show the face of the bot. */
function ItemMark({ item, t }: { item: InboxItem; t: Palette }) {
  const bot = useStore($bots)?.find(known => known.name === item.profile)
  const mood: FaceMood | undefined = item.tone === 'running' ? item.mood : undefined

  if (item.tone === 'failed') {
    return (
      <View style={[styles.mark, { backgroundColor: t.redBg }]}>
        <Feather color={t.red} name="alert-triangle" size={16} />
      </View>
    )
  }

  return bot ? <BotAvatar bot={bot} mood={mood} size={32} t={t} /> : <BotFace look={defaultLook(item.profile ?? 'default')} mood={mood} size={32} />
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  scrim: { backgroundColor: 'rgba(17,19,23,0.38)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 24 },
    elevation: 12,
    overflow: 'visible'
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  title: { flex: 1, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  clear: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 6 },
  round: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexGrow: 0 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm },
  chip: { minHeight: 36, paddingHorizontal: 13, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: 14, fontWeight: '600' },
  chipCount: { fontSize: 12, opacity: 0.65 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, maxWidth: 760, width: '100%', alignSelf: 'center' },
  label: { fontSize: 13, fontWeight: '600', paddingTop: 14, paddingBottom: space.sm, paddingHorizontal: 2 },
  calm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: 14, borderRadius: radius.lg - 2 },
  request: { marginBottom: space.md, gap: space.sm },
  requestHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 2 },
  list: { borderRadius: radius.lg - 2, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  item: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, paddingHorizontal: 14 },
  itemTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  itemLine: { lineHeight: 18 },
  mark: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  empty: { paddingTop: space.lg, textAlign: 'center' },
  handleZone: { height: 26, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 4 },
  handle: { width: 40, height: 5, borderRadius: 3 }
})
