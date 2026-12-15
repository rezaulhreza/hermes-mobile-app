/**
 * The Routines tab: the schedules of the host (see `cron.ts`) as a person
 * reads them. A strip shows today, with a dot for each run that is known and
 * a mark for now. Under it the routines are in groups: the ones that failed,
 * the ones that run now, the ones that will run, the paused ones.
 */

import { type Schedule, untilWords, whenWords } from './cron'
import type { FaceMood } from './face'
import { clockWords } from './format'

export type RoutineGroupKey = 'look' | 'running' | 'scheduled' | 'paused' | 'finished'

export interface RoutineGroup {
  key: RoutineGroupKey
  title: string
  data: Schedule[]
}

const TITLES: Record<RoutineGroupKey, string> = {
  look: 'Needs a look',
  running: 'Running now',
  scheduled: 'Scheduled',
  paused: 'Paused',
  finished: 'Finished'
}

/** A routine whose last run failed and which still runs (not paused, not finished, not running again now). */
export const routineFailed = (schedule: Schedule): boolean => schedule.failed && schedule.state !== 'completed' && schedule.state !== 'paused' && !schedule.running

/** The group of one routine. */
export function routineGroup(schedule: Schedule): RoutineGroupKey {
  if (schedule.running) {
    return 'running'
  }

  if (routineFailed(schedule)) {
    return 'look'
  }

  return schedule.state === 'paused' ? 'paused' : schedule.state === 'completed' ? 'finished' : 'scheduled'
}

/** The groups that have a routine in them, in the order of the screen. The order inside a group is the host's. */
export function routineGroups(schedules: readonly Schedule[]): RoutineGroup[] {
  const keys: RoutineGroupKey[] = ['look', 'running', 'scheduled', 'paused', 'finished']

  return keys.map(key => ({ key, title: TITLES[key], data: schedules.filter(schedule => routineGroup(schedule) === key) })).filter(group => group.data.length)
}

/** A routine is on when it can still run: not paused and not finished. */
export const routineOn = (schedule: Schedule): boolean => schedule.state !== 'paused' && schedule.state !== 'completed'

/** "5 on · 1 paused". */
export function routineSummary(schedules: readonly Schedule[]): string {
  const on = schedules.filter(routineOn).length
  const paused = schedules.filter(schedule => schedule.state === 'paused').length

  return [`${on} on`, paused ? `${paused} paused` : ''].filter(Boolean).join(' · ')
}

/** The first sentence of a fault, short enough for a row. */
function faultLine(error: string): string {
  const first = error.trim().split('\n')[0]
  const sentence = /^(.+?[.!?])(\s|$)/.exec(first)?.[1] ?? first

  return sentence.length > 90 ? `${sentence.slice(0, 89)}…` : sentence
}

/** The line under the name of a routine: when it runs, and how it is now. */
export function routineLine(schedule: Schedule, now: number): string {
  const when = whenWords(schedule.when, new Date(now))

  if (routineFailed(schedule)) {
    const at = schedule.lastRunAt ? `Failed at ${clockWords(new Date(schedule.lastRunAt))}.` : 'The last run failed.'

    return [at, schedule.lastError ? faultLine(schedule.lastError) : ''].filter(Boolean).join(' ')
  }

  const state = schedule.running
    ? 'Running now'
    : schedule.state === 'paused'
      ? 'Paused'
      : schedule.state === 'completed'
        ? 'Finished'
        : schedule.nextRunAt
          ? `Next ${untilWords(schedule.nextRunAt, now)}`
          : 'Waiting'

  return `${when} · ${state}`
}

/** A routine that runs now has a working face. */
export const routineMood = (schedule: Schedule): FaceMood => (schedule.running ? 'work' : 'idle')

export type DayMarkKind = 'done' | 'failed' | 'running' | 'next'

export interface DayMark {
  id: string
  /** Where on the strip, 0 to 100: the share of the day. */
  at: number
  kind: DayMarkKind
  /** "Morning brief at 7:00 am, done". */
  label: string
}

function dayStart(now: number): number {
  const day = new Date(now)

  day.setHours(0, 0, 0, 0)

  return day.getTime()
}

/** Where `time` is in the day of `now`, 0 to 100. Null for another day. */
export function dayPercent(time: number, now: number): number | null {
  const start = dayStart(now)
  const end = new Date(start)

  end.setDate(end.getDate() + 1)

  return time >= start && time < end.getTime() ? ((time - start) / (end.getTime() - start)) * 100 : null
}

const MARK_WORDS: Record<DayMarkKind, string> = { done: 'done', failed: 'failed', running: 'running now', next: 'to come' }

/**
 * The runs of today the host told about: the last run of each routine and its
 * next one, when they fall on this day. A routine that runs often shows these
 * two only, not every run.
 */
export function dayMarks(schedules: readonly Schedule[], now: number): DayMark[] {
  return schedules
    .flatMap(schedule => {
      const marks: Omit<DayMark, 'label'>[] = []

      if (schedule.running) {
        marks.push({ id: `${schedule.id}:now`, at: dayPercent(now, now) ?? 0, kind: 'running' })
      } else if (schedule.lastRunAt !== null) {
        const at = dayPercent(schedule.lastRunAt, now)

        if (at !== null) {
          marks.push({ id: `${schedule.id}:last`, at, kind: routineFailed(schedule) ? 'failed' : 'done' })
        }
      }

      if (routineOn(schedule) && schedule.nextRunAt !== null && schedule.nextRunAt > now) {
        const at = dayPercent(schedule.nextRunAt, now)

        if (at !== null) {
          marks.push({ id: `${schedule.id}:next`, at, kind: 'next' })
        }
      }

      return marks.map(mark => {
        const time = mark.kind === 'running' ? now : mark.kind === 'next' ? (schedule.nextRunAt as number) : (schedule.lastRunAt as number)

        return { ...mark, label: `${schedule.name} at ${clockWords(new Date(time))}, ${MARK_WORDS[mark.kind]}` }
      })
    })
    .sort((a, b) => a.at - b.at)
}

/** "3 done · 1 failed · 2 to come". Empty when nothing runs today. */
export function dayWords(marks: readonly DayMark[]): string {
  const count = (kind: DayMarkKind) => marks.filter(mark => mark.kind === kind).length
  const parts: [number, string][] = [
    [count('done'), 'done'],
    [count('failed'), 'failed'],
    [count('running'), 'running'],
    [count('next'), 'to come']
  ]

  return parts
    .filter(([number]) => number)
    .map(([number, word]) => `${number} ${word}`)
    .join(' · ')
}
