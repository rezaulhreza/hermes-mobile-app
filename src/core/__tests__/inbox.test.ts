import type { Bot } from '../bots'
import type { Schedule } from '../cron'
import {
  bellCount,
  conversationOwners,
  FINISHED_KEPT,
  failedItems,
  finishedItems,
  inboxCounts,
  inboxShows,
  keepFinished,
  newlyFinished,
  requestKindWords,
  requestProfile,
  runningItems
} from '../inbox'
import type { AgentRequest } from '../requests'
import type { SessionRow } from '../sessions'

const bot = (name: string, more: Partial<Bot> = {}): Bot => ({
  name,
  title: name === 'default' ? 'Hermes' : name.charAt(0).toUpperCase() + name.slice(1),
  description: '',
  model: '',
  isDefault: name === 'default',
  look: null,
  chatId: null,
  chatRoot: null,
  chatCount: 0,
  preview: '',
  lastActive: 0,
  working: false,
  skillCount: 0,
  hasAvatar: false,
  section: null,
  pinned: false,
  hidden: false,
  groups: [],
  formerNames: [],
  ...more
})

const schedule = (id: string, more: Partial<Schedule> = {}): Schedule => ({
  id,
  name: id,
  prompt: id,
  when: 'every 30m',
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

const row = (id: string, profile: string | null, title = id): SessionRow => ({ id, title, profile, is_default_profile: profile === null })
const approval: AgentRequest = { id: 'r1', sessionId: 'live-1', kind: 'approval', command: 'ls', description: '', choices: ['once', 'deny'], smartDenied: false }

describe('bellCount', () => {
  it('counts the requests and the routines that failed, not the ones that ran well', () => {
    const schedules = [schedule('a', { failed: true }), schedule('b'), schedule('c', { failed: true, state: 'paused' })]

    expect(bellCount([approval], schedules)).toBe(2)
    expect(bellCount([], null)).toBe(0)
  })
})

describe('requests', () => {
  it('says what a request asks', () => {
    expect(requestKindWords(approval)).toBe('asks to run a command')
    expect(requestKindWords({ id: 'q', sessionId: 's', kind: 'clarify', questions: [] })).toBe('has a question')
  })

  it('finds the bot of a request by its conversation, then by a row, else none', () => {
    expect(requestProfile(approval, [{ sessionId: 'live-1', storedId: 's1', profile: 'ops' }], [], 'default')).toBe('ops')
    expect(requestProfile(approval, [{ sessionId: 'live-1', storedId: 's1' }], [], 'default')).toBe('default')
    expect(requestProfile(approval, [], [row('live-1', 'writer')], 'default')).toBe('writer')
    expect(requestProfile(approval, [], [], 'default')).toBeNull()
  })
})

describe('failedItems', () => {
  it('lists each failed routine with the first line of its fault', () => {
    const [item] = failedItems([schedule('price', { name: 'Price watch', failed: true, lastError: 'The site refused the request.\nTrace', profile: 'researcher' })])

    expect(item).toMatchObject({ tone: 'failed', title: 'Price watch', line: 'The site refused the request.', profile: 'researcher', target: { routine: { id: 'price', profile: 'researcher' } } })
  })
})

describe('runningItems', () => {
  const bots = [bot('default'), bot('ops', { working: true, chatId: 'ops-own' }), bot('writer', { working: true, chatId: 'w-own' })]

  it('lists replies, chats with work left, routines in flight and bots at work', () => {
    const items = runningItems({
      bots,
      rows: [row('a', null, 'Morning brief'), row('b', 'writer', 'Launch post'), row('c', null)],
      live: { a: 'working', c: 'waiting' },
      work: { b: { subagents: 2, background: 0 } },
      schedules: [schedule('sync', { name: 'Calendar sync', running: true })]
    })

    expect(items.map(item => [item.title, item.line, item.mood])).toEqual([
      ['Hermes is replying', 'Morning brief', 'think'],
      ['Launch post', '2 helpers at work', 'work'],
      ['Calendar sync', 'A routine is running', 'work'],
      ['Ops is working', 'On a task of its own', 'work']
    ])
  })
})

describe('finished chats', () => {
  it('sees a chat that stopped working, and not one that now waits', () => {
    const fresh = newlyFinished({ a: 'working', b: 'working', c: 'waiting' }, { b: 'waiting' }, [row('a', 'ops', 'Deploy')], 5000)

    expect(fresh).toEqual([{ id: 'a', title: 'Deploy', profile: 'ops', at: 5000 }])
  })

  it('keeps the newest first, once each, up to the limit', () => {
    const many = Array.from({ length: FINISHED_KEPT + 3 }, (_, index) => ({ id: `x${index}`, title: '', at: index }))
    const kept = keepFinished(many.slice(1), [{ id: 'x5', title: 'again', at: 99 }])

    expect(kept[0]).toMatchObject({ id: 'x5', title: 'again' })
    expect(kept.filter(item => item.id === 'x5')).toHaveLength(1)
    expect(kept).toHaveLength(FINISHED_KEPT)
  })

  it('names the bot that finished', () => {
    const [item] = finishedItems([{ id: 'a', title: 'Deploy', profile: 'ops', at: 1000 }], [bot('default'), bot('ops')], 2000)

    expect(item).toMatchObject({ title: 'Ops finished', line: 'Deploy', when: 'now', tone: 'done' })
  })
})

describe('the chips', () => {
  it('counts each chip', () => {
    expect(inboxCounts(2, 1, 3, 4)).toEqual({ all: 10, need: 3, running: 3, bots: 4 })
  })

  it('shows the failed routines under Needs you', () => {
    expect(inboxShows('need')).toEqual({ need: true, failed: true, running: false, done: false })
    expect(inboxShows('bots')).toEqual({ need: false, failed: false, running: false, done: true })
  })
})

describe('conversationOwners', () => {
  const chat = (sessionId: string, profile?: string) => ({ sessionId, storedId: `s-${sessionId}`, profile, transcript: { items: [sessionId] } })

  it('keeps the last list while no chat opened, closed or changed bot', () => {
    const before = conversationOwners([chat('a'), chat('b', 'ops')], [])
    const grown = [chat('a'), { ...chat('b', 'ops'), transcript: { items: ['b', 'more'] } }]

    expect(before).toEqual([{ sessionId: 'a', storedId: 's-a', profile: undefined }, { sessionId: 'b', storedId: 's-b', profile: 'ops' }])
    expect(conversationOwners(grown, before)).toBe(before)
  })

  it('gives a new list when a chat opens', () => {
    const before = conversationOwners([chat('a')], [])

    expect(conversationOwners([chat('a'), chat('c')], before)).toHaveLength(2)
  })
})
