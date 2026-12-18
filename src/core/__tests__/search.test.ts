import { fold, matchScore, SCREENS, searchEverything, type SearchInput } from '../search'

const sessions = [
  { id: 'a', title: 'Flight to Lisbon', last_active: 3 },
  { id: 'b', title: 'Groceries', preview: 'milk from the Lisbon shop', last_active: 2 },
  { id: 'c', title: 'Tax return', last_active: 1 }
]

const agents = [
  { name: 'default', title: 'Hermes', description: 'The host' },
  { name: 'travel', title: 'Travel', description: 'Plans trips to Lisbon' }
]

const base: SearchInput = { query: '', scope: 'all', sessions, hits: [], agents, defaultAgent: 'Hermes' }

const keys = (input: Partial<SearchInput>) => searchEverything({ ...base, ...input }).map(section => [section.key, section.data.map(item => item.key)])

describe('fold and matchScore', () => {
  it('ignores case and accents', () => {
    expect(fold('Café ÉTÉ')).toBe('cafe ete')
  })

  it('scores the start, a word start and the inside', () => {
    expect(matchScore('Lisbon trip', 'lis')).toBe(3)
    expect(matchScore('To Lisbon', 'lis')).toBe(2)
    expect(matchScore('Analysis', 'lys')).toBe(1)
    expect(matchScore('Paris', 'lis')).toBe(0)
  })
})

describe('searchEverything', () => {
  it('shows recent chats before the first key', () => {
    expect(keys({})).toEqual([['recent', ['chat:a', 'chat:b', 'chat:c']]])
  })

  it('lists every screen in the Settings scope with no words', () => {
    const [section] = searchEverything({ ...base, scope: 'settings' })

    expect(section!.key).toBe('screens')
    expect(section!.data.length).toBeGreaterThan(10)
  })

  it('puts the best title match on top and the rest in groups, with actions', () => {
    const hits = [
      { id: 'a', title: 'Flight to Lisbon', snippet: 'to >>>Lisbon<<<' },
      { id: 'z', title: 'Weekend ideas', snippet: 'in >>>Lisbon<<<' }
    ]

    expect(keys({ query: 'lisbon', hits })).toEqual([
      ['top', ['chat:a']],
      ['chats', ['chat:b']],
      // "Flight to Lisbon" was found by its title: it shows once.
      ['messages', ['message:z']],
      ['agents', ['agent:travel']],
      ['actions', ['action:new-chat', 'action:new-routine']]
    ])
  })

  it('names the words and the agent in the new chat action', () => {
    const actions = searchEverything({ ...base, query: ' tram ' }).find(section => section.key === 'actions')!

    expect(actions.data[0]).toMatchObject({ title: 'New chat about “tram”', subtitle: 'With Hermes' })
  })

  it('finds a setting by a keyword', () => {
    expect(keys({ query: 'dark', scope: 'settings' })).toEqual([['screens', ['screen:appearance']]])
  })

  it('makes an agent the top hit when it matches best', () => {
    expect(keys({ query: 'herm' })[0]).toEqual(['top', ['agent:default']])
  })

  it('makes the first message the top hit when nothing else matches', () => {
    expect(keys({ query: 'tram', hits: [{ id: 'z', title: 'Weekend', snippet: '>>>tram<<< 28' }] })[0]).toEqual(['top', ['message:z']])
  })

  it('shows only its kind in a scope, with no top hit or actions', () => {
    expect(keys({ query: 'lisbon', scope: 'chats' })).toEqual([['chats', ['chat:a', 'chat:b']]])
  })

  it('keeps every message match in the Messages scope', () => {
    const hits = [{ id: 'a', title: 'Flight', snippet: '' }, { id: 'a', title: 'Flight', snippet: '' }]

    expect(keys({ query: 'lisbon', scope: 'messages', hits })).toEqual([['messages', ['message:a']]])
  })

  it('limits each group under All', () => {
    const many = Array.from({ length: 10 }, (_, index) => ({ id: String(index), title: `Lisbon ${index}` }))
    const chats = searchEverything({ ...base, query: 'lisbon', sessions: many }).find(section => section.key === 'chats')!

    expect(chats.data).toHaveLength(4)
  })
})

describe('the Settings screen', () => {
  it('is still found by search, though it is not an Apps tile', () => {
    expect(SCREENS.find(entry => entry.id === 'settings')?.opens).toEqual({ path: '/settings' })
  })
})
