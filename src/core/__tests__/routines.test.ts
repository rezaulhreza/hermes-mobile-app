import type { Schedule } from '../cron'
import { dayMarks, dayPercent, dayWords, routineFailed, routineGroups, routineLine, routineMood, routineOn, routineSummary } from '../routines'

const schedule = (id: string, more: Partial<Schedule> = {}): Schedule => ({
  id,
  name: id,
  prompt: id,
  when: '0 9 * * *',
  state: 'scheduled',
  nextRunAt: null,
  lastRunAt: null,
  failed: false,
  lastError: '',
  deliver: 'local',
  profile: 'default',
  scriptOnly: false,
  home: '',
  running: false,
  cancelled: null,
  catchUp: null,
  ...more
})

// 13:40 on a day, in the time zone of the machine.
const now = new Date(2026, 11, 15, 13, 40).getTime()
const at = (hour: number, minute = 0, day = 15) => new Date(2026, 11, day, hour, minute).getTime()

describe('routineGroups', () => {
  it('puts each routine in its group, in the order of the screen', () => {
    const groups = routineGroups([
      schedule('paused', { state: 'paused' }),
      schedule('ok'),
      schedule('broken', { failed: true }),
      schedule('busy', { running: true, failed: true }),
      schedule('done', { state: 'completed', failed: true })
    ])

    expect(groups.map(group => [group.title, group.data.map(item => item.id)])).toEqual([
      ['Needs a look', ['broken']],
      ['Running now', ['busy']],
      ['Scheduled', ['ok']],
      ['Paused', ['paused']],
      ['Finished', ['done']]
    ])
  })

  it('leaves out an empty group', () => {
    expect(routineGroups([schedule('ok')]).map(group => group.key)).toEqual(['scheduled'])
  })
})

describe('routineFailed and routineOn', () => {
  it('counts a failure only for a routine that still runs', () => {
    expect(routineFailed(schedule('a', { failed: true }))).toBe(true)
    expect(routineFailed(schedule('a', { failed: true, state: 'paused' }))).toBe(false)
    expect(routineFailed(schedule('a', { failed: true, running: true }))).toBe(false)
  })

  it('is on unless paused or finished', () => {
    expect(routineOn(schedule('a'))).toBe(true)
    expect(routineOn(schedule('a', { state: 'paused' }))).toBe(false)
    expect(routineOn(schedule('a', { state: 'completed' }))).toBe(false)
  })
})

describe('routineSummary', () => {
  it('counts the routines that are on and the paused ones', () => {
    expect(routineSummary([schedule('a'), schedule('b'), schedule('c', { state: 'paused' })])).toBe('2 on · 1 paused')
    expect(routineSummary([schedule('a')])).toBe('1 on')
  })
})

describe('routineLine', () => {
  it('says when a failed routine failed, and the first sentence of the fault', () => {
    expect(routineLine(schedule('a', { failed: true, lastRunAt: at(10), lastError: 'The site refused the request. Status 403.\nMore' }), now)).toBe('Failed at 10:00 am. The site refused the request.')
  })

  it('says when the others run, and how they are now', () => {
    expect(routineLine(schedule('a', { nextRunAt: now + 20 * 60_000 }), now)).toBe('Every day at 9:00 am · Next in 20 min')
    expect(routineLine(schedule('a', { running: true }), now)).toBe('Every day at 9:00 am · Running now')
    expect(routineLine(schedule('a', { state: 'paused' }), now)).toBe('Every day at 9:00 am · Paused')
  })

  it('gives a running routine a working face', () => {
    expect(routineMood(schedule('a', { running: true }))).toBe('work')
    expect(routineMood(schedule('a'))).toBe('idle')
  })
})

describe('the day strip', () => {
  it('places a time on the strip of its day only', () => {
    expect(dayPercent(at(12), now)).toBeCloseTo(50)
    expect(dayPercent(at(0), now)).toBe(0)
    expect(dayPercent(at(12, 0, 16), now)).toBeNull()
  })

  it('marks the last and next runs of today', () => {
    const marks = dayMarks(
      [
        schedule('brief', { lastRunAt: at(7), nextRunAt: at(7, 0, 16) }),
        schedule('price', { failed: true, lastRunAt: at(10), nextRunAt: at(16) }),
        schedule('sync', { running: true, lastRunAt: at(13, 10), nextRunAt: at(13, 30) }),
        schedule('spend', { nextRunAt: at(18) }),
        schedule('paused', { state: 'paused', lastRunAt: at(8), nextRunAt: at(20) })
      ],
      now
    )

    expect(marks.map(mark => [mark.id, mark.kind])).toEqual([
      ['brief:last', 'done'],
      ['paused:last', 'done'],
      ['price:last', 'failed'],
      ['sync:now', 'running'],
      ['price:next', 'next'],
      ['spend:next', 'next']
    ])
    expect(marks[0].label).toBe('brief at 7:00 am, done')
    expect(dayWords(marks)).toBe('2 done · 1 failed · 1 running · 2 to come')
  })

  it('says nothing for a day with no run', () => {
    expect(dayWords([])).toBe('')
  })
})
