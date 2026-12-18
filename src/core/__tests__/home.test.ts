import type { Bot } from '../bots'
import {
  agentItems,
  agentMenu,
  agentScreenItems,
  agentViewFor,
  botThreads,
  chosenView,
  dateItems,
  dayGroups,
  DEFAULT_HOME_VIEW,
  homeMenu,
  homeViewOf,
  isDefaultView,
  openThreads,
  searchChats,
  THREAD_FIRST,
  threadLine,
  toggledThreads,
  withAgentView
} from '../home'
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

const base = { live: {}, work: {}, read: {}, narrowed: false, now: 1_000_000_000 }

describe('botThreads', () => {
  it('puts each chat under the agent that owns it, the main agent for the host profile', () => {
    const threads = botThreads({ ...base, bots: [bot('default'), bot('ops')], rows: [row('a', null), row('b', 'ops'), row('c', 'default')] })

    expect(threads.map(thread => [thread.key, thread.chats.map(chat => chat.id)])).toEqual([
      ['default', ['a', 'c']],
      ['ops', ['b']]
    ])
  })

  it('gives a profile the agents do not know yet a group of its own', () => {
    const threads = botThreads({ ...base, bots: [bot('default')], rows: [row('x', 'writer', { last_active: 500 })] })

    expect(threads[0]).toMatchObject({ key: 'writer', title: 'Writer', bot: undefined })
  })

  it('adds the long chat of an agent once, and keeps it out of a narrowed list', () => {
    const ops = bot('ops', { chatId: 'own', preview: 'Backup done', lastActive: 50 })

    expect(botThreads({ ...base, bots: [ops], rows: [] })[0].chats).toMatchObject([{ id: 'own', title: 'Bot Chat', profile: 'ops' }])
    expect(botThreads({ ...base, bots: [ops], rows: [row('own', 'ops')] })[0].chats).toHaveLength(1)
    expect(botThreads({ ...base, narrowed: true, bots: [ops], rows: [] })).toEqual([])
  })

  it('sorts agents by newest activity, pinned first and put-away last', () => {
    const threads = botThreads({
      ...base,
      bots: [bot('a', { lastActive: 10, hidden: true }), bot('b', { lastActive: 5 }), bot('c', { lastActive: 50 }), bot('d', { lastActive: 1, pinned: true })],
      rows: []
    })

    expect(threads.map(thread => thread.key)).toEqual(['d', 'c', 'b', 'a'])
  })

  it('counts unread and needs-you chats, and the newest chat', () => {
    const [thread] = botThreads({
      ...base,
      live: { b: 'waiting' },
      asking: new Set(['c']),
      bots: [bot('ops')],
      rows: [row('a', 'ops', { unread: true, last_active: 300 }), row('b', 'ops'), row('c', 'ops', { last_active: 50 })]
    })

    expect(thread).toMatchObject({ unread: 1, needsYou: 2, state: 'waiting' })
    expect(thread.newest?.id).toBe('a')
  })

  it('says an agent replies when a turn runs, and works when only helpers run', () => {
    const replying = botThreads({ ...base, live: { a: 'working' }, bots: [bot('ops')], rows: [row('a', 'ops')] })[0]
    const working = botThreads({ ...base, work: { a: { subagents: 1, background: 0 } }, bots: [bot('ops')], rows: [row('a', 'ops')] })[0]

    expect([replying.state, replying.mood]).toEqual(['replying', 'think'])
    expect([working.state, working.mood]).toEqual(['working', 'work'])
  })

  it('puts live and pinned chats first, then by the sort', () => {
    const rows = [
      row('old', 'ops', { last_active: 10, started_at: 900 }),
      row('new', 'ops', { last_active: 500, started_at: 1 }),
      row('pin', 'ops', { last_active: 1, pinned: true }),
      row('live', 'ops', { last_active: 2 })
    ]
    const updated = botThreads({ ...base, live: { live: 'working' }, bots: [bot('ops')], rows })[0]
    const created = botThreads({ ...base, live: { live: 'working' }, bots: [bot('ops')], rows, view: { ...DEFAULT_HOME_VIEW, sort: 'created' } })[0]

    expect(updated.chats.map(chat => chat.id)).toEqual(['live', 'pin', 'new', 'old'])
    expect(created.chats.map(chat => chat.id)).toEqual(['live', 'pin', 'old', 'new'])
  })

  it('filters the chats of one agent by its own view, and counts before the filter', () => {
    const now = 1_000_000 * 1000
    const rows = [row('a', 'ops', { unread: true, last_active: 1_000_000 - 60 }), row('b', 'ops', { last_active: 1_000_000 - 3 * 86_400 }), row('c', 'writer', { last_active: 1 })]
    const view = withAgentView(DEFAULT_HOME_VIEW, 'ops', { show: 'unread' })
    const threads = botThreads({ ...base, now, bots: [bot('ops'), bot('writer')], rows, view })

    expect(threads.find(thread => thread.key === 'ops')?.chats.map(chat => chat.id)).toEqual(['a'])
    expect(threads.find(thread => thread.key === 'ops')?.newest?.id).toBe('a')
    expect(threads.find(thread => thread.key === 'writer')?.chats).toHaveLength(1)

    const today = botThreads({ ...base, now, bots: [bot('ops')], rows, view: { ...DEFAULT_HOME_VIEW, activity: 'day' } })

    expect(today[0].chats.map(chat => chat.id)).toEqual(['a'])
  })

  it('handles 2,000 chats of 100 agents in one quick pass', () => {
    const bots = Array.from({ length: 100 }, (_, index) => bot(`b${index}`, { lastActive: index }))
    const rows = Array.from({ length: 2000 }, (_, index) => row(`r${index}`, `b${index % 100}`, { last_active: index, unread: index % 7 === 0 }))
    const started = performance.now()
    const threads = botThreads({ ...base, bots, rows })

    expect(threads).toHaveLength(100)
    expect(threads[0].chats).toHaveLength(20)
    expect(performance.now() - started).toBeLessThan(100)
  })
})

describe('threadLine', () => {
  it('shows the newest chat and when, and never a count', () => {
    const [thread] = botThreads({ ...base, now: 200_000, bots: [bot('ops')], rows: [row('a', 'ops', { title: 'Deploy', last_active: 200 - 360 })] })

    expect(threadLine({ ...thread, newest: { ...thread.chats[0], last_active: 200 - 360 } }, 200_000)).toBe('Deploy · 6m')
    expect(threadLine({ ...thread, newest: undefined })).toBe('No chats yet')
  })

  it('names the long chat of an agent', () => {
    const [thread] = botThreads({ ...base, bots: [bot('ops', { chatId: 'own', lastActive: 100 })], rows: [] })

    expect(threadLine(thread, 100_000)).toMatch(/^Chat with Ops/)
  })
})

describe('open agents', () => {
  it('opens the first agent when nothing is saved', () => {
    const threads = botThreads({ ...base, bots: [bot('a', { lastActive: 2 }), bot('b', { lastActive: 1 })], rows: [] })

    expect([...openThreads(undefined, threads)]).toEqual(['a'])
    expect([...openThreads([], threads)]).toEqual([])
  })

  it('toggles one agent', () => {
    expect(toggledThreads(new Set(['a']), 'b')).toEqual(['a', 'b'])
    expect(toggledThreads(new Set(['a', 'b']), 'a')).toEqual(['b'])
  })
})

describe('agentItems', () => {
  it('lists each header, the first chats of an open agent and its All chats row', () => {
    const rows = Array.from({ length: 5 }, (_, index) => row(`o${index}`, 'ops', { last_active: 100 - index }))
    const threads = botThreads({ ...base, bots: [bot('ops', { lastActive: 200 }), bot('writer')], rows })
    const items = agentItems(threads, new Set(['ops', 'writer']))

    expect(items.map(item => item.key)).toEqual(['a:ops', ...rows.slice(0, THREAD_FIRST).map(chat => `c:${chat.id}`), 'all:ops', 'a:writer', 'e:writer'])
    expect(agentItems(threads, new Set()).map(item => item.kind)).toEqual(['agent', 'agent'])
  })
})

describe('day groups', () => {
  const now = new Date(2026, 11, 18, 15, 0).getTime()
  const at = (date: Date) => date.getTime() / 1000

  const rows = [
    row('today', 'ops', { last_active: at(new Date(2026, 11, 18, 9)) }),
    row('unread', 'ops', { last_active: at(new Date(2026, 2, 12)), unread: true }),
    row('week', 'ops', { last_active: at(new Date(2026, 11, 14)) }),
    row('earlier', 'ops', { last_active: at(new Date(2026, 11, 2)) })
  ]

  it('puts unread first on the screen of an agent, then today, this week and earlier', () => {
    expect(agentScreenItems(rows, now).map(item => item.key)).toEqual(['d:unread', 'c:unread', 'd:today', 'c:today', 'd:week', 'c:week', 'd:earlier', 'c:earlier'])
  })

  it('leaves out an empty group, and the unread group when not asked', () => {
    expect(dayGroups(rows, now, false).map(group => group.group)).toEqual(['today', 'week', 'earlier'])
  })

  it('groups the home by date across agents', () => {
    const threads = botThreads({ ...base, now, bots: [bot('ops')], rows })
    const items = dateItems(threads, { ...DEFAULT_HOME_VIEW, group: 'date' }, now)

    expect(items.filter(item => item.kind === 'day').map(item => (item as { title: string }).title)).toEqual(['Today', 'This week', 'Earlier'])
  })
})

describe('searchChats', () => {
  it('finds words in the title, the first words or the last message', () => {
    const rows = [row('a', null, { title: 'Flight to Lisbon' }), row('b', null, { preview: 'Window seat' }), row('c', null, { last: { role: 'assistant', text: 'Pay by six' } })]

    expect(searchChats(rows, 'lisbon').map(chat => chat.id)).toEqual(['a'])
    expect(searchChats(rows, 'SEAT').map(chat => chat.id)).toEqual(['b'])
    expect(searchChats(rows, 'pay').map(chat => chat.id)).toEqual(['c'])
    expect(searchChats(rows, '  ')).toHaveLength(3)
  })
})

describe('views', () => {
  it('reads a saved view with care', () => {
    expect(homeViewOf(null)).toEqual(DEFAULT_HOME_VIEW)
    expect(homeViewOf({ show: 'unread', group: 'nope', agents: { ops: { sort: 'created' }, bad: 3 } })).toEqual({
      ...DEFAULT_HOME_VIEW,
      show: 'unread',
      agents: { ops: { show: 'all', sort: 'created', activity: 'all' }, bad: { show: 'all', sort: 'updated', activity: 'all' } }
    })
  })

  it('keeps an agent choice apart, and drops it when it equals the list', () => {
    const view = withAgentView(DEFAULT_HOME_VIEW, 'ops', { show: 'unread' })

    expect(agentViewFor(view, 'ops').show).toBe('unread')
    expect(agentViewFor(view, 'writer').show).toBe('all')
    expect(isDefaultView(view)).toBe(false)
    expect(withAgentView(view, 'ops', { show: 'all' }).agents).toEqual({})
  })

  it('applies a menu choice', () => {
    expect(chosenView(DEFAULT_HOME_VIEW, 'group:date')?.group).toBe('date')
    expect(chosenView(DEFAULT_HOME_VIEW, 'show:needs-you')?.show).toBe('needs-you')
    expect(chosenView(agentViewFor(DEFAULT_HOME_VIEW, 'ops'), 'group:date')).toBeNull()
    expect(chosenView(DEFAULT_HOME_VIEW, 'reset')).toBeNull()
  })

  it('checks the current choices in the menus', () => {
    const menu = homeMenu({ ...DEFAULT_HOME_VIEW, sort: 'created' }, true)
    const sort = menu.find(item => item.id === 'sort')

    expect(sort?.children?.find(item => item.checked)?.id).toBe('sort:created')
    expect(menu.at(-1)?.children?.find(item => item.id === 'archived')?.checked).toBe(true)
    expect(menu.at(-1)?.children?.find(item => item.id === 'reset')?.disabled).toBe(false)
    expect(homeMenu(DEFAULT_HOME_VIEW, false).at(-1)?.children?.find(item => item.id === 'reset')?.disabled).toBe(true)
    expect(agentMenu(DEFAULT_HOME_VIEW, 'Ops').at(-1)?.children?.map(item => item.title)).toEqual(['New chat with Ops', 'All chats', 'Profile and settings'])
  })
})
