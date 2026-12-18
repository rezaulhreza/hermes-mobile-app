import { actOnCard, cardFallback, cardMessages, cardsLeft, catchUpLine, catchUpQueue, catchUpSummary, caughtUpLine, currentCard, readCount, requestsByChat, startCatchUp, swipeOutcome, undoCard } from '../catch-up'
import type { SessionRow } from '../sessions'

const row = (id: string, last_active: number, more: Partial<SessionRow> = {}): SessionRow => ({ id, title: id, last_active, ...more })

const rows = [
  row('read', 50),
  row('u-new', 400, { unread: true }),
  row('u-old', 100, { unread: true }),
  row('ask-old', 200),
  row('ask-new', 300, { unread: true }),
  row('gone', 10, { unread: true, archived: true })
]
const live = { 'ask-old': 'waiting' as const }
const asking = new Set(['ask-new'])

describe('catchUpQueue', () => {
  it('puts needs-you first, newest first, then unread, oldest first', () => {
    expect(catchUpQueue(rows, live, asking).map(item => [item.row.id, item.reason])).toEqual([
      ['ask-new', 'needs-you'],
      ['ask-old', 'needs-you'],
      ['u-old', 'unread'],
      ['u-new', 'unread']
    ])
  })
})

describe('catchUpSummary', () => {
  it('counts each chat once, with the oldest date', () => {
    expect(catchUpSummary(rows, live, asking)).toEqual({ unread: 2, needsYou: 2, oldest: 100 })
  })

  it('says the line of the Catch up row', () => {
    const now = new Date(2026, 11, 18).getTime()
    const oldest = new Date(2026, 2, 12).getTime() / 1000

    expect(catchUpLine({ unread: 3, needsYou: 2, oldest }, now)).toBe('3 unread · 2 need you · oldest 12 Mar')
    expect(catchUpLine({ unread: 0, needsYou: 1, oldest: null }, now)).toBe('1 needs you')
    expect(catchUpLine({ unread: 0, needsYou: 0, oldest: null }, now)).toBeNull()
  })
})

describe('the cards', () => {
  const queue = catchUpQueue(rows, live, asking)

  it('reads and keeps cards in order, and ends', () => {
    let state = startCatchUp(queue)

    expect(cardsLeft(state)).toBe(4)
    state = actOnCard(state, 'read')
    state = actOnCard(state, 'kept')
    expect(currentCard(state)?.row.id).toBe('u-old')
    expect(cardsLeft(state)).toBe(2)
    state = actOnCard(actOnCard(state, 'read'), 'read')
    expect(currentCard(state)).toBeNull()
    expect(actOnCard(state, 'read')).toBe(state)
    expect(readCount(state)).toBe(3)
    expect(caughtUpLine(state, 0)).toBe('3 chats read. 1 kept unread. Nothing needs you.')
    expect(caughtUpLine(startCatchUp([]), 1)).toBe('1 still needs you.')
  })

  it('brings the last card back with what was done to it', () => {
    const state = actOnCard(actOnCard(startCatchUp(queue), 'kept'), 'read')
    const undone = undoCard(state)

    expect(undone?.item.row.id).toBe('ask-old')
    expect(undone?.action).toBe('read')
    expect(currentCard(undone!.state)?.row.id).toBe('ask-old')
    expect(undoCard(startCatchUp(queue))).toBeNull()
  })
})

describe('swipeOutcome', () => {
  it('reads to the right and keeps to the left past a third of the width', () => {
    expect(swipeOutcome(150, 0, 400)).toBe('read')
    expect(swipeOutcome(-150, 0, 400)).toBe('kept')
    expect(swipeOutcome(60, 0, 400)).toBeNull()
  })

  it('takes a fast flick, and its direction wins', () => {
    expect(swipeOutcome(40, 1200, 400)).toBe('read')
    expect(swipeOutcome(140, -1200, 400)).toBe('kept')
    expect(swipeOutcome(10, 1200, 400)).toBeNull()
  })
})

describe('requestsByChat', () => {
  it('finds the chat of a request by its stored id', () => {
    const byChat = requestsByChat([{ sessionId: 'live-1' }, { sessionId: 'stored-2' }, { sessionId: 'live-1' }], [{ sessionId: 'live-1', storedId: 'stored-1' }])

    expect(byChat.get('stored-1')).toHaveLength(2)
    expect(byChat.get('stored-2')).toHaveLength(1)
  })
})

describe('cardMessages', () => {
  it('keeps the last words of the user and the agent, oldest first', () => {
    const rows = [
      { id: 1, role: 'user', content: 'one' },
      { id: 2, role: 'assistant', content: 'two', tool_calls: [{ id: 't', function: { name: 'shell', arguments: '{}' } }] },
      { id: 3, role: 'tool', tool_call_id: 't', content: 'out' },
      { id: 4, role: 'assistant', content: 'three' },
      { id: 5, role: 'user', content: 'four' }
    ]

    expect(cardMessages(rows).map(message => message.text)).toEqual(['two', 'three', 'four'])
  })

  it('falls back to the last line the list knows', () => {
    expect(cardFallback({ id: 'a', last: { role: 'assistant', text: 'Done.' } })).toEqual([{ role: 'assistant', text: 'Done.' }])
    expect(cardFallback({ id: 'a', preview: 'Hello' })).toEqual([{ role: 'user', text: 'Hello' }])
    expect(cardFallback({ id: 'a' })).toEqual([])
  })
})
