import type { Bot } from '../bots'
import { botThreads, moreWords, openThreads, shownChats, threadLine, toggledThreads } from '../home'
import type { SessionRow } from '../sessions'

const bot = (name: string, more: Partial<Bot> = {}): Bot => ({
  name,
  title: name.charAt(0).toUpperCase() + name.slice(1),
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

const row = (id: string, profile: string | null, more: Partial<SessionRow> = {}): SessionRow => ({
  id,
  title: id,
  profile,
  is_default_profile: profile === null || profile === 'default',
  last_active: 100,
  ...more
})

const base = { live: {}, work: {}, read: {}, narrowed: false }

describe('botThreads', () => {
  it('puts each chat under the bot that owns it, the main bot for the host profile', () => {
    const threads = botThreads({ ...base, bots: [bot('default'), bot('ops')], rows: [row('a', null), row('b', 'ops'), row('c', 'default')] })

    expect(threads.map(thread => [thread.key, thread.chats.map(chat => chat.id)])).toEqual([
      ['default', ['a', 'c']],
      ['ops', ['b']]
    ])
  })

  it('gives a profile the bots do not know yet a group of its own', () => {
    const threads = botThreads({ ...base, bots: [bot('default')], rows: [row('x', 'writer', { last_active: 500 })] })

    expect(threads[0]).toMatchObject({ key: 'writer', title: 'Writer', bot: undefined })
  })

  it('adds the long chat of a bot once, and keeps it out of a narrowed list', () => {
    const ops = bot('ops', { chatId: 'own', preview: 'Backup done', lastActive: 50 })

    expect(botThreads({ ...base, bots: [ops], rows: [] })[0].chats).toMatchObject([{ id: 'own', title: 'Bot Chat', profile: 'ops' }])
    expect(botThreads({ ...base, bots: [ops], rows: [row('own', 'ops')] })[0].chats).toHaveLength(1)
    expect(botThreads({ ...base, narrowed: true, bots: [ops], rows: [] })).toEqual([])
  })

  it('says what each bot does now, and how its face moves', () => {
    const threads = botThreads({
      ...base,
      bots: [bot('a'), bot('b'), bot('c', { working: true }), bot('d')],
      rows: [row('1', 'a'), row('2', 'b'), row('3', 'd')],
      live: { '1': 'waiting', '2': 'working' }
    })
    const of = (key: string) => threads.find(thread => thread.key === key)

    expect(of('a')).toMatchObject({ state: 'waiting', mood: 'idle' })
    expect(of('b')).toMatchObject({ state: 'replying', mood: 'think' })
    expect(of('c')).toMatchObject({ state: 'working', mood: 'work' })
    expect(of('d')).toMatchObject({ state: undefined, mood: 'idle' })
  })

  it('counts a chat with helpers or background jobs as work', () => {
    const [thread] = botThreads({ ...base, bots: [bot('a')], rows: [row('1', 'a')], work: { '1': { subagents: 1, background: 0 } } })

    expect(thread.state).toBe('working')
  })

  it('counts unread chats', () => {
    const [thread] = botThreads({ ...base, bots: [bot('a')], rows: [row('1', 'a', { unread: true }), row('2', 'a'), row('3', 'a', { unread: true })] })

    expect(thread.unread).toBe(2)
  })

  it('orders the chats of a bot: live, pinned, then the newest', () => {
    const [thread] = botThreads({
      ...base,
      bots: [bot('a')],
      rows: [row('old', 'a', { last_active: 1 }), row('new', 'a', { last_active: 9 }), row('pin', 'a', { pinned: true, last_active: 2 }), row('run', 'a', { last_active: 0 })],
      live: { run: 'working' }
    })

    expect(thread.chats.map(chat => chat.id)).toEqual(['run', 'pin', 'new', 'old'])
  })

  it('orders the bots: pinned first, put away last, the rest by newest activity', () => {
    const threads = botThreads({
      ...base,
      bots: [bot('quiet', { lastActive: 1 }), bot('busy', { lastActive: 9 }), bot('away', { hidden: true, lastActive: 99 }), bot('fav', { pinned: true })],
      rows: []
    })

    expect(threads.map(thread => thread.key)).toEqual(['fav', 'busy', 'quiet', 'away'])
  })

  it('shows one bot only when the profile filter names it', () => {
    expect(botThreads({ ...base, only: 'b', bots: [bot('a'), bot('b')], rows: [] }).map(thread => thread.key)).toEqual(['b'])
  })
})

describe('threadLine', () => {
  const now = 10_000 * 1000

  it('names the newest chat of a shut bot, with its time', () => {
    const [thread] = botThreads({ ...base, bots: [bot('a')], rows: [row('Old', 'a', { last_active: 1 }), row('Flight to Lisbon', 'a', { last_active: 10_000 - 120 })] })

    expect(threadLine(thread, false, now)).toBe('Flight to Lisbon · 2m')
  })

  it('counts the chats of an open bot', () => {
    const [thread] = botThreads({ ...base, bots: [bot('a')], rows: [row('1', 'a'), row('2', 'a')] })

    expect(threadLine(thread, true, now)).toBe('2 chats')
  })

  it('says when a bot has no chat', () => {
    expect(threadLine(botThreads({ ...base, bots: [bot('a')], rows: [] })[0], false, now)).toBe('No chats yet')
  })

  it('counts every chat the host has, not only the page on the phone', () => {
    const [thread] = botThreads({ ...base, bots: [bot('a')], rows: [row('1', 'a'), row('2', 'a')], totals: { a: 395 } })

    expect(thread.total).toBe(395)
    expect(threadLine(thread, true, now)).toBe('395 chats')
  })

  it('keeps the count of the rows on the phone for a narrowed list', () => {
    const [thread] = botThreads({ ...base, narrowed: true, bots: [bot('a')], rows: [row('1', 'a')], totals: { a: 395 } })

    expect(thread.total).toBeUndefined()
    expect(threadLine(thread, true, now)).toBe('1 chat')
  })
})

describe('open bots', () => {
  const threads = botThreads({ ...base, bots: [bot('a', { lastActive: 2 }), bot('b', { lastActive: 1 })], rows: [] })

  it('opens the first bot when nothing is saved, and keeps what is saved', () => {
    expect([...openThreads(undefined, threads, false)]).toEqual(['a'])
    expect([...openThreads([], threads, false)]).toEqual([])
    expect([...openThreads(['b'], threads, false)]).toEqual(['b'])
  })

  it('opens every bot for a search', () => {
    expect([...openThreads([], threads, true)]).toEqual(['a', 'b'])
  })

  it('toggles one bot', () => {
    expect(toggledThreads(new Set(['a']), 'b')).toEqual(['a', 'b'])
    expect(toggledThreads(new Set(['a', 'b']), 'a')).toEqual(['b'])
  })
})

describe('shownChats and moreWords', () => {
  const [thread] = botThreads({
    ...base,
    bots: [bot('a')],
    rows: Array.from({ length: 20 }, (_, index) => row(`c${index}`, 'a', { last_active: 100 - index, unread: index === 15 }))
  })

  it('shows the first chats and every later unread one', () => {
    const shown = shownChats(thread, 3, {})

    expect(shown.map(chat => chat.id)).toEqual(['c0', 'c1', 'c2', 'c15'])
    expect(moreWords(thread, shown.length)).toBe('Show 10 more')
  })

  it('says nothing more when every chat shows', () => {
    expect(moreWords(thread, 20)).toBeNull()
    expect(moreWords(thread, 18)).toBe('Show 2 more')
  })
})
