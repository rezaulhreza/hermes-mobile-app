import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, type LayoutChangeEvent, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native'
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'

import { BotFace } from '@/components/bot-face'
import { BotAvatar } from '@/components/bot-sheet'
import { NewScheduleSheet, ScheduleSheet, useDelivery } from '@/components/schedule-sheets'
import { Button, Notice } from '@/components/ui'
import { defaultLook } from '@/core/avatars'
import type { Schedule } from '@/core/cron'
import { faultWords } from '@/core/format'
import { type DayMark, dayMarks, dayPercent, dayWords, routineFailed, routineGroups, routineLine, routineMood, routineOn, routineSummary } from '@/core/routines'
import { tap } from '@/native/haptics'
import { $bots } from '@/store/bots'
import { $schedules, loadSchedules, pauseSchedule, runSchedule } from '@/store/cron'
import { $linkState } from '@/store/link'
import { type Palette, radius, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { TAB_BAR_CLEARANCE } from './_layout'

const say = (error: unknown) => Alert.alert('That did not work', faultWords(error))
const keyOf = (schedule: Schedule) => `${schedule.profile}:${schedule.id}`

/** Work the bots do at a time, with nobody there: today on a strip, then each routine with its switch. */
export default function Routines() {
  const t = useTheme()
  const schedules = useStore($schedules)
  const linkState = useStore($linkState)
  const bots = useStore($bots)
  const delivery = useDelivery()
  // A link from elsewhere (the notification panel) can name the routine to open.
  const params = useLocalSearchParams<{ open?: string }>()
  const [failure, setFailure] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // The switch moves at once; the list of the host says the truth when it answers.
  const [turning, setTurning] = useState<Record<string, boolean>>({})
  const [running, setRunning] = useState<string | null>(null)
  const open = schedules?.find(schedule => keyOf(schedule) === openKey || schedule.id === openKey)

  const [opened, setOpened] = useState<string | undefined>(undefined)

  if (params.open !== opened) {
    setOpened(params.open)

    if (params.open) {
      setOpenKey(params.open)
    }
  }

  const load = useCallback(() => loadSchedules().then(() => setFailure(null), error => setFailure(faultWords(error))), [])

  useFocusEffect(
    useCallback(() => {
      if (linkState === 'open') {
        void load()
      }
    }, [linkState, load])
  )

  // "Next in 5 min" and the mark of now must stay true while the screen is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)

    return () => clearInterval(timer)
  }, [])

  const isOn = (schedule: Schedule) => turning[keyOf(schedule)] ?? routineOn(schedule)

  const turn = (schedule: Schedule, on: boolean) => {
    tap()
    setTurning(current => ({ ...current, [keyOf(schedule)]: on }))
    pauseSchedule(schedule, !on)
      .catch(say)
      .finally(() =>
        setTurning(current => {
          const next = { ...current }

          delete next[keyOf(schedule)]

          return next
        })
      )
  }

  const again = (schedule: Schedule) => {
    tap()
    setRunning(keyOf(schedule))
    runSchedule(schedule)
      .catch(say)
      .finally(() => setRunning(null))
  }

  const marks = schedules ? dayMarks(schedules, now) : []
  const sections = schedules ? routineGroups(schedules).map(group => ({ ...group, data: group.data })) : []

  const header = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.fill}>
          <Text style={[type.small, { color: t.muted }]}>{schedules ? routineSummary(schedules) : ' '}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: t.ink }]}>
            Routines
          </Text>
        </View>
        <Pressable
          accessibilityLabel="New routine"
          accessibilityRole="button"
          disabled={!schedules}
          onPress={() => setAdding(true)}
          style={({ pressed }) => [styles.round, { backgroundColor: t.inverse }, (pressed || !schedules) && styles.pressed]}
        >
          <Feather color={t.onInverse} name="plus" size={20} />
        </Pressable>
      </View>
      {schedules?.length ? <DayStrip marks={marks} now={now} onOpen={id => setOpenKey(id)} t={t} /> : null}
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: t.bg }]}>
      {!schedules ? (
        <>
          {header}
          {failure ? (
            <Notice action={<Button label="Try again" onPress={() => void load()} />} detail={failure} icon="alert-triangle" title="Could not read the routines" />
          ) : (
            <View style={styles.center}>
              <ActivityIndicator color={t.muted} />
            </View>
          )}
        </>
      ) : (
        <SectionList
          ListEmptyComponent={
            <Notice
              action={<Button icon="plus" label="Add a routine" onPress={() => setAdding(true)} tone="primary" />}
              detail="Tell a bot to do something every morning, every hour, or once at a time."
              icon="clock"
              title="No routines yet"
            />
          }
          ListHeaderComponent={header}
          contentContainerStyle={styles.content}
          keyExtractor={keyOf}
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                setRefreshing(true)
                void load().finally(() => setRefreshing(false))
              }}
              refreshing={refreshing}
              tintColor={t.muted}
            />
          }
          renderItem={({ item }) => {
            const on = isOn(item)
            const bot = bots?.find(known => known.name === item.profile)
            const failed = routineFailed(item) && on
            const mood = routineMood(item)

            return (
              <Pressable
                accessibilityHint="Opens the routine"
                accessibilityLabel={`${item.name}. ${routineLine(item, now)}`}
                accessibilityRole="button"
                onPress={() => setOpenKey(keyOf(item))}
                style={({ pressed }) => [styles.row, { borderTopColor: t.line }, pressed && { backgroundColor: t.soft }]}
              >
                <View style={[styles.rowBody, !on && styles.off]}>
                  {bot ? <BotAvatar bot={bot} mood={mood} size={34} t={t} /> : <BotFace look={defaultLook(item.profile)} mood={mood} size={34} />}
                  <View style={styles.fill}>
                    <Text numberOfLines={2} style={[styles.name, { color: t.ink }]}>
                      {item.name}
                    </Text>
                    <Text numberOfLines={2} style={[type.small, styles.line, { color: failed ? t.red : t.muted }]}>
                      {routineLine(item, now)}
                    </Text>
                    <View style={styles.deliver}>
                      <Feather color={t.muted} name="arrow-right" size={12} />
                      <Text numberOfLines={1} style={[styles.deliverText, { color: t.muted }]}>
                        {delivery.label(item.deliver)}
                      </Text>
                    </View>
                    {item.running ? <Sweep t={t} /> : null}
                    {failed ? (
                      <View style={styles.actions}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={running === keyOf(item)}
                          onPress={() => again(item)}
                          style={({ pressed }) => [styles.pill, { backgroundColor: t.inverse }, pressed && styles.pressed]}
                        >
                          {running === keyOf(item) ? <ActivityIndicator color={t.onInverse} size="small" /> : <Text style={[styles.pillText, { color: t.onInverse }]}>Run again</Text>}
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => setOpenKey(keyOf(item))} style={({ pressed }) => [styles.pill, { backgroundColor: t.soft }, pressed && styles.pressed]}>
                          <Text style={[styles.pillText, { color: t.ink }]}>See the error</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                </View>
                {item.state === 'completed' ? null : <Toggle label={`${item.name} on`} on={on} onChange={value => turn(item, value)} t={t} />}
              </Pressable>
            )
          }}
          renderSectionHeader={({ section }) => <Text style={[styles.section, { color: t.muted }]}>{section.title}</Text>}
          sections={sections}
          stickySectionHeadersEnabled={false}
        />
      )}

      {open ? <ScheduleSheet now={now} onClose={() => setOpenKey(null)} schedule={open} /> : null}
      {adding ? <NewScheduleSheet onClose={() => setAdding(false)} /> : null}
    </SafeAreaView>
  )
}

const HOURS = ['00', '06', '12', '18', '24']

/** Today on one line: the part that is past, the mark of now, and a dot for each run the host told about. */
function DayStrip({ marks, now, onOpen, t }: { marks: DayMark[]; now: number; onOpen: (id: string) => void; t: Palette }) {
  const reduce = useReducedMotion()
  const grow = useSharedValue(reduce ? 1 : 0)
  const [width, setWidth] = useState(0)
  const nowAt = dayPercent(now, now) ?? 0
  const words = dayWords(marks)

  useEffect(() => {
    grow.value = withTiming(1, { duration: 1100, easing: Easing.bezier(0.32, 0.72, 0, 1) })
  }, [grow])

  // The past grows from the start of the day to now, once, when the strip shows.
  const past = useAnimatedStyle(() => ({ width: ((width * nowAt) / 100) * grow.value }))

  return (
    <View style={[styles.today, { backgroundColor: t.paper, borderColor: t.line }]}>
      <View style={styles.todayTop}>
        <Text style={[styles.todayTitle, { color: t.ink }]}>Today</Text>
        <Text style={[type.small, { color: t.muted }]}>{words || 'Nothing runs today'}</Text>
      </View>
      <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={styles.strip}>
        <View style={[styles.track, { backgroundColor: t.soft }]} />
        <Animated.View style={[styles.track, { backgroundColor: t.ink }, past]} />
        <View style={[styles.now, { left: `${nowAt}%`, backgroundColor: t.accentFill }]} />
        <Text style={[styles.nowText, { left: `${nowAt}%`, color: t.accent }]}>Now</Text>
        {marks.map(mark => (
          <Pressable
            accessibilityLabel={mark.label}
            accessibilityRole="button"
            hitSlop={6}
            key={mark.id}
            onPress={() => onOpen(mark.id.slice(0, mark.id.lastIndexOf(':')))}
            style={[styles.markHit, { left: `${mark.at}%` }]}
          >
            {mark.kind === 'running' ? <Ring t={t} /> : null}
            <View style={[styles.mark, markStyle(mark, t)]} />
          </Pressable>
        ))}
      </View>
      <View style={styles.hours}>
        {HOURS.map(hour => (
          <Text key={hour} style={[styles.hour, { color: t.muted }]}>
            {hour}
          </Text>
        ))}
      </View>
    </View>
  )
}

function markStyle(mark: DayMark, t: Palette) {
  switch (mark.kind) {
    case 'failed':
      return { backgroundColor: t.red }
    case 'running':
      return { backgroundColor: t.accentFill, borderWidth: 2, borderColor: t.ink }
    case 'next':
      return { backgroundColor: t.paper, borderWidth: 2, borderColor: t.muted }
    default:
      return { backgroundColor: t.ink }
  }
}

/** A lime ring that grows from the dot of a run in flight. None under reduce motion. */
function Ring({ t }: { t: Palette }) {
  const reduce = useReducedMotion()
  const beat = useSharedValue(0)

  useEffect(() => {
    if (!reduce) {
      beat.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false)
    }
  }, [beat, reduce])

  const style = useAnimatedStyle(() => ({ opacity: interpolate(beat.value, [0, 1], [0.7, 0]), transform: [{ scale: 1 + beat.value * 1.8 }] }))

  return reduce ? null : <Animated.View pointerEvents="none" style={[styles.ring, { backgroundColor: t.accentFill }, style]} />
}

/** A bar with a lime light that runs across it: the routine runs now. */
function Sweep({ t }: { t: Palette }) {
  const reduce = useReducedMotion()
  const run = useSharedValue(0)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    if (!reduce) {
      run.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.bezier(0.45, 0, 0.55, 1) }), -1, false)
    }
  }, [reduce, run])

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -width * 0.4 + run.value * width * 1.4 }] }))

  return (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[styles.sweepTrack, { backgroundColor: t.soft }]}>
      <Animated.View style={[styles.sweep, { backgroundColor: t.accentFill }, reduce ? styles.sweepStill : style]} />
    </View>
  )
}

/** An on and off switch with a knob that springs across. */
function Toggle({ on, onChange, label, t }: { on: boolean; onChange: (on: boolean) => void; label: string; t: Palette }) {
  const place = useSharedValue(on ? 1 : 0)

  useEffect(() => {
    place.value = withSpring(on ? 1 : 0, { damping: 14, stiffness: 260 })
  }, [on, place])

  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: place.value * 20 }] }))

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => onChange(!on)}
      style={[styles.toggle, { backgroundColor: on ? t.accentFill : t.line }]}
    >
      <Animated.View style={[styles.knob, knob]} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  content: { paddingHorizontal: space.lg, paddingBottom: TAB_BAR_CLEARANCE, maxWidth: 760, width: '100%', alignSelf: 'center', flexGrow: 1 },
  header: { paddingTop: space.lg, paddingBottom: space.xs, gap: space.lg },
  topRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  round: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  today: { paddingTop: space.lg, paddingHorizontal: 14, paddingBottom: space.md, borderRadius: radius.lg - 2, borderWidth: StyleSheet.hairlineWidth },
  todayTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingBottom: space.xxl },
  todayTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  strip: { height: 28 },
  track: { position: 'absolute', left: 0, right: 0, top: 13, height: 2, borderRadius: 1 },
  now: { position: 'absolute', top: -12, bottom: -4, width: 2, marginLeft: -1, borderRadius: 1 },
  nowText: { position: 'absolute', top: -28, width: 40, marginLeft: -20, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  markHit: { position: 'absolute', top: 4, width: 20, height: 20, marginLeft: -10, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 10, height: 10, borderRadius: 5 },
  ring: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  hours: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6 },
  hour: { fontSize: 11 },
  section: { fontSize: 13, fontWeight: '600', paddingTop: 22, paddingBottom: space.sm, paddingHorizontal: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  rowBody: { flex: 1, flexDirection: 'row', gap: space.md },
  off: { opacity: 0.55 },
  name: { fontSize: 15, fontWeight: '600' },
  line: { lineHeight: 18 },
  deliver: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
  deliverText: { flex: 1, fontSize: 12 },
  sweepTrack: { height: 4, marginTop: space.xs + 2, borderRadius: 2, overflow: 'hidden' },
  sweep: { width: '40%', height: 4, borderRadius: 2 },
  sweepStill: { width: '100%', opacity: 0.6 },
  actions: { flexDirection: 'row', gap: space.sm, paddingTop: 6 },
  pill: { minHeight: 36, minWidth: 96, paddingHorizontal: 14, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 13, fontWeight: '600' },
  toggle: { width: 51, height: 31, borderRadius: 16, padding: 2 },
  knob: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 }
})
