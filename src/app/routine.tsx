import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { BotFace } from '@/components/bot-face'
import { BotAvatar } from '@/components/bot-sheet'
import { Markdown } from '@/components/markdown'
import { ScheduleSheet, SheetFrame, useDelivery } from '@/components/schedule-sheets'
import { Sweep } from '@/components/sweep'
import { Button, IconButton, Notice } from '@/components/ui'
import { defaultLook } from '@/core/avatars'
import { RUN_RESULT_WORDS, runDuration, runHistory, type RunResult, type ScheduleRun } from '@/core/cron'
import { dateWords, faultWords, relativeTime } from '@/core/format'
import { routineFailed, routineLine, routineMood } from '@/core/routines'
import { tap } from '@/native/haptics'
import { $bots } from '@/store/bots'
import { $routineRuns, $schedules, forgetRuns, loadRunText, refreshRuns, runSchedule, runsKey } from '@/store/cron'
import { $linkState } from '@/store/link'
import { type Palette, radius, space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

const say = (error: unknown) => Alert.alert('That did not work', faultWords(error))

function resultColour(result: RunResult, t: Palette): string {
  return result === 'done' ? t.green : result === 'failed' ? t.red : result === 'running' ? t.accent : t.muted
}

/** One routine: what it is and how it is now, then every run it made, newest first. A run opens the conversation it wrote. */
export default function Routine() {
  const t = useTheme()
  const { id, profile } = useLocalSearchParams<{ id: string; profile?: string }>()
  const schedule = useStore($schedules)?.find(item => item.id === id && (!profile || item.profile === profile))
  const bots = useStore($bots)
  const linkState = useStore($linkState)
  const delivery = useDelivery()
  const runs = useStore($routineRuns)[schedule ? runsKey(schedule) : ''] ?? null
  const [failure, setFailure] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [starting, setStarting] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // The whole text of a run that has no conversation, open over the screen.
  const [reading, setReading] = useState<{ title: string; text: string | null } | null>(null)

  const load = useCallback(async () => {
    if (!schedule) {
      return
    }

    try {
      await refreshRuns(schedule)
      setFailure(null)
    } catch (error) {
      setFailure(faultWords(error))
    }
    // The history is read again when a run starts or ends, not on every change of the routine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule?.id, schedule?.profile, schedule?.running, schedule?.lastRunAt])

  useFocusEffect(
    useCallback(() => {
      if (linkState === 'open') {
        void load()
      }
    }, [linkState, load])
  )

  // The history belongs to this screen: it goes when the screen closes.
  useEffect(() => () => (schedule ? forgetRuns(schedule) : undefined), [schedule?.id, schedule?.profile]) // eslint-disable-line react-hooks/exhaustive-deps

  // The length of a run in flight counts up; "2h" ages.
  const running = Boolean(schedule?.running)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), running ? 5_000 : 30_000)

    return () => clearInterval(timer)
  }, [running])

  if (!schedule) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: t.bg }]}>
        <View style={styles.top}>
          <IconButton icon="chevron-left" label="Back" onPress={() => router.back()} />
        </View>
        <Notice detail="It may have been deleted on another device." icon="clock" title="This routine is not there" />
      </SafeAreaView>
    )
  }

  const bot = bots?.find(known => known.name === schedule.profile)
  const failed = routineFailed(schedule)
  const history = runs ? runHistory(runs, schedule, now) : null

  const openRun = (run: ScheduleRun) => {
    tap()

    if (run.hasChat) {
      // A run of the agent is a conversation of the host: the chat screen shows all of it.
      router.push({ pathname: '/chat/[id]', params: { id: run.id, title: run.title || schedule.name, ...(schedule.profile && schedule.profile !== 'default' ? { profile: schedule.profile } : {}) } })

      return
    }

    setReading({ title: run.at ? relativeTime(run.at / 1000) : 'Run', text: null })
    loadRunText(schedule, run).then(
      text => setReading(current => current && { ...current, text: text || 'This run wrote nothing.' }),
      error => setReading(current => current && { ...current, text: faultWords(error) })
    )
  }

  const runNow = () => {
    tap()
    setStarting(true)
    runSchedule(schedule)
      .then(() => load())
      .catch(say)
      .finally(() => setStarting(false))
  }

  const header = (
    <View style={styles.head}>
      <View style={styles.who}>
        {bot ? <BotAvatar bot={bot} mood={routineMood(schedule)} size={48} t={t} /> : <BotFace look={defaultLook(schedule.profile)} mood={routineMood(schedule)} size={48} />}
        <View style={styles.fill}>
          <Text accessibilityRole="header" style={[styles.name, { color: t.ink }]}>
            {schedule.name}
          </Text>
          <Text style={[type.small, { color: failed ? t.red : t.muted }]}>{routineLine(schedule, now)}</Text>
          <View style={styles.deliver}>
            <Feather color={t.muted} name="arrow-right" size={12} />
            <Text numberOfLines={1} style={[styles.small, { color: t.muted }]}>
              {delivery.label(schedule.deliver)}
            </Text>
          </View>
        </View>
      </View>
      {failed && schedule.lastError ? <Text style={[type.small, styles.error, { color: t.red, backgroundColor: t.redBg }]}>{schedule.lastError}</Text> : null}
      <View style={styles.actions}>
        <Button busy={starting} disabled={schedule.running || schedule.state === 'completed'} icon="zap" label={schedule.running ? 'Running now' : failed ? 'Run again' : 'Run now'} onPress={runNow} style={styles.fill} tone="primary" />
        <Button icon="sliders" label="Change" onPress={() => setEditing(true)} style={styles.fill} />
      </View>
      <Text style={[styles.label, { color: t.muted }]}>Runs</Text>
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: t.bg }]}>
      <View style={[styles.top, { borderBottomColor: t.line }]}>
        <IconButton icon="chevron-left" label="Back" onPress={() => router.back()} />
        <Text style={[type.heading, styles.fill, { color: t.ink }]}>Routine</Text>
      </View>
      <FlatList
        ListEmptyComponent={
          history === null ? (
            failure ? (
              <Notice action={<Button label="Try again" onPress={() => void load()} />} detail={failure} icon="alert-triangle" title="Could not read the runs" />
            ) : (
              <ActivityIndicator color={t.muted} style={styles.wait} />
            )
          ) : (
            <Text style={[type.small, styles.empty, { color: t.muted }]}>It has not run yet.</Text>
          )
        }
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        data={history ?? []}
        keyExtractor={run => run.id}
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
        renderItem={({ item: run, index }) => {
          const opens = run.hasChat || !run.id.startsWith('now:')
          const length = runDuration(run, now)
          const words = [RUN_RESULT_WORDS[run.result], length].filter(Boolean).join(' · ')

          return (
            <Pressable
              accessibilityHint={opens ? (run.hasChat ? 'Opens the conversation of this run' : 'Shows what this run wrote') : undefined}
              accessibilityLabel={`${run.at ? dateWords(new Date(run.at), new Date(now)) : 'Run'}. ${words}. ${run.title}`}
              accessibilityRole={opens ? 'button' : 'text'}
              disabled={!opens}
              onPress={() => openRun(run)}
              style={({ pressed }) => [styles.run, { borderTopColor: t.line }, index === 0 && styles.first, pressed && { backgroundColor: t.soft }]}
            >
              <View style={[styles.dot, { backgroundColor: resultColour(run.result, t) }]} />
              <View style={styles.fill}>
                <View style={styles.runTop}>
                  <Text numberOfLines={1} style={[styles.when, { color: t.ink }]}>
                    {run.at ? dateWords(new Date(run.at), new Date(now)) : 'Now'}
                  </Text>
                  <Text style={[styles.small, styles.result, { color: resultColour(run.result, t) }]}>{words}</Text>
                </View>
                {run.title && run.title !== 'Running now' ? (
                  <Text numberOfLines={2} style={[type.small, { color: t.muted }]}>
                    {run.title}
                  </Text>
                ) : null}
                {run.result === 'running' ? <Sweep t={t} /> : null}
              </View>
              {opens ? <Feather color={t.muted} name="chevron-right" size={16} /> : null}
            </Pressable>
          )
        }}
      />
      {editing ? <ScheduleSheet now={now} onClose={() => setEditing(false)} schedule={schedule} /> : null}
      {reading ? (
        <SheetFrame onClose={() => setReading(null)} title={`Run, ${reading.title}`}>
          {reading.text === null ? <ActivityIndicator color={t.muted} /> : <Markdown text={reading.text} />}
        </SheetFrame>
      ) : null}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center', flexGrow: 1 },
  head: { paddingTop: space.lg, gap: space.md },
  who: { flexDirection: 'row', gap: space.md },
  name: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  deliver: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
  small: { fontSize: 12 },
  error: { padding: space.md, borderRadius: radius.md, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: space.md },
  label: { fontSize: 13, fontWeight: '600', paddingTop: space.md, paddingBottom: space.xs, paddingHorizontal: 2 },
  run: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  first: { borderTopWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  runTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  when: { flex: 1, fontSize: 15, fontWeight: '600' },
  result: { fontWeight: '600' },
  empty: { paddingTop: space.lg, textAlign: 'center' },
  wait: { paddingTop: space.xl }
})
