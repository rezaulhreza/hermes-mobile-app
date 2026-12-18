import { chatHead, chatMenuItems, chatSubtitle, NO_HEAD, remoteScreenLabel, shallowEqual, startedWords, usageFacts } from '../chat-header'
import { leafItems } from '../menu'

describe('chatHead', () => {
  it('keeps only what the header shows', () => {
    const head = chatHead({ title: 'Flight', storedId: 's1', info: { model: 'anthropic/sonnet', reasoning_effort: 'medium' }, transcript: { running: true } })

    expect(head).toEqual({ title: 'Flight', model: 'anthropic/sonnet', reasoning: 'medium', running: true, storedId: 's1' })
  })

  it('is the empty head without a conversation', () => {
    expect(chatHead(undefined)).toBe(NO_HEAD)
  })

  it('is equal while only the transcript text changes', () => {
    const a = chatHead({ title: 'T', info: { model: 'm' }, transcript: { running: true } })
    const b = chatHead({ title: 'T', info: { model: 'm' }, transcript: { running: true } })

    expect(a).not.toBe(b)
    expect(shallowEqual(a, b)).toBe(true)
    expect(shallowEqual(a, { ...b, running: false })).toBe(false)
  })
})

describe('shallowEqual', () => {
  it('compares primitives and key counts', () => {
    expect(shallowEqual(1, 1)).toBe(true)
    expect(shallowEqual<unknown>(null, {})).toBe(false)
    expect(shallowEqual<object>({ a: 1 }, { a: 1, b: 2 })).toBe(false)
  })
})

describe('chatSubtitle', () => {
  it('joins agent, model and reasoning', () => {
    expect(chatSubtitle({ agent: 'Hermes', title: 'Flight', model: 'anthropic/Sonnet 5.5', reasoning: 'medium' })).toBe('Hermes · Sonnet 5.5 · Medium')
  })

  it('leaves out the agent when the title is its name, and an unknown level', () => {
    expect(chatSubtitle({ agent: 'QA', title: 'QA', model: 'm', reasoning: 'weird' })).toBe('m')
  })
})

describe('startedWords', () => {
  const now = new Date(2026, 11, 18, 15, 0)

  it('says today, yesterday or the day', () => {
    expect(startedWords(new Date(2026, 11, 18, 9, 12).getTime() / 1000, now)).toBe('started today at 9:12 am')
    expect(startedWords(new Date(2026, 11, 17, 18, 0).getTime() / 1000, now)).toBe('started yesterday at 6:00 pm')
    expect(startedWords(new Date(2026, 10, 11, 8, 0).getTime() / 1000, now)).toBe('started 11 Nov')
  })

  it('is empty without a time', () => {
    expect(startedWords(null, now)).toBe('')
  })
})

describe('remoteScreenLabel', () => {
  it('names the view and says when the user holds the screen', () => {
    expect(remoteScreenLabel(false)).toBe('Remote screen')
    expect(remoteScreenLabel(true)).toBe('Remote screen: you have it')
  })
})

describe('usageFacts', () => {
  it('rounds the context percent and formats a priced cost', () => {
    expect(usageFacts({ context_percent: 38.6, context_max: 200_000, cost_usd: 0.4234, cost_status: 'estimated' })).toEqual({ contextPercent: 39, cost: '$0.42' })
  })

  it('shows nothing the host does not give', () => {
    expect(usageFacts({ context_percent: 10, context_max: 0 })).toEqual({ contextPercent: null, cost: null })
    expect(usageFacts(null)).toEqual({ contextPercent: null, cost: null })
  })

  it('hides a cost with no price or one a plan pays', () => {
    expect(usageFacts({ cost_usd: 0, cost_status: 'included' }).cost).toBeNull()
    expect(usageFacts({ cost_usd: 1, cost_status: 'unknown' }).cost).toBeNull()
    expect(usageFacts({ cost_usd: 0.001 }).cost).toBe('$<0.01')
  })
})

describe('chatMenuItems', () => {
  const ids = (items: ReturnType<typeof chatMenuItems>) => leafItems(items).map(item => item.id)

  it('has every action of a chat, in order, with delete last and destructive', () => {
    const items = chatMenuItems({ pinned: false, archived: false, botChat: false, holdsScreen: false })

    expect(ids(items)).toEqual(['pin', 'rename', 'unread', 'side', 'branch', 'export-markdown', 'export-json', 'plan', 'screen', 'archive', 'delete'])
    expect(leafItems(items).at(-1)?.destructive).toBe(true)
    expect(items.every(group => group.inline)).toBe(true)
  })

  it('says unpin, move back and who holds the screen', () => {
    const titles = leafItems(chatMenuItems({ pinned: true, archived: true, botChat: false, holdsScreen: true })).map(item => item.title)

    expect(titles).toContain('Unpin')
    expect(titles).toContain('Move back to the list')
    expect(titles).toContain('Remote screen: you have it')
  })

  it('keeps the long chat of a bot from rename, archive, delete and unread', () => {
    expect(ids(chatMenuItems({ pinned: false, archived: false, botChat: true, holdsScreen: false }))).toEqual(['side', 'branch', 'export-markdown', 'export-json', 'plan', 'screen'])
  })
})
