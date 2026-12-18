import type { GatewayEvent } from '../gateway/gateway-events'
import { DeltaWait, isStreamDelta, joinDeltas, STREAM_FLUSH_MS } from '../stream-batch'

const delta = (type: 'message.delta' | 'reasoning.delta', text: string, more: Partial<GatewayEvent> = {}): GatewayEvent =>
  ({ type, session_id: 's', payload: { text }, ...more }) as GatewayEvent

describe('isStreamDelta', () => {
  it('knows the events that carry a piece of text', () => {
    expect(isStreamDelta(delta('message.delta', 'a'))).toBe(true)
    expect(isStreamDelta(delta('reasoning.delta', 'a'))).toBe(true)
    expect(isStreamDelta({ type: 'message.complete' } as GatewayEvent)).toBe(false)
  })
})

describe('joinDeltas', () => {
  it('joins pieces of the same kind that come one after another', () => {
    const joined = joinDeltas([delta('message.delta', 'Hel'), delta('message.delta', 'lo'), delta('message.delta', ' there')])

    expect(joined).toHaveLength(1)
    expect(joined[0]).toMatchObject({ type: 'message.delta', payload: { text: 'Hello there' } })
  })

  it('keeps the order when the kind changes', () => {
    const joined = joinDeltas([delta('reasoning.delta', 'think '), delta('reasoning.delta', 'more'), delta('message.delta', 'Answer'), delta('reasoning.delta', 'again')])

    expect(joined.map(event => [event.type, (event.payload as { text: string }).text])).toEqual([
      ['reasoning.delta', 'think more'],
      ['message.delta', 'Answer'],
      ['reasoning.delta', 'again']
    ])
  })

  it('keeps the newest generation of the turn', () => {
    const joined = joinDeltas([delta('message.delta', 'a', { execution_generation: 3 }), delta('message.delta', 'b', { execution_generation: 4 })])

    expect(joined[0].execution_generation).toBe(4)
  })

  it('gives nothing for nothing', () => {
    expect(joinDeltas([])).toEqual([])
  })
})

describe('DeltaWait', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const setup = () => {
    const drawn: [string, string[]][] = []
    const wait = new DeltaWait((sessionId, events) => drawn.push([sessionId, events.map(event => (event.payload as { text: string }).text)]))

    return { drawn, wait }
  }

  it('draws the pieces of each chat once, after a short wait', () => {
    const { drawn, wait } = setup()

    wait.add('a', delta('message.delta', 'Hel'))
    wait.add('a', delta('message.delta', 'lo'))
    wait.add('b', delta('message.delta', 'Hi'))
    expect(drawn).toEqual([])

    jest.advanceTimersByTime(STREAM_FLUSH_MS)
    expect(drawn).toEqual([
      ['a', ['Hello']],
      ['b', ['Hi']]
    ])
  })

  it('draws one chat at once when something else must come after its text', () => {
    const { drawn, wait } = setup()

    wait.add('a', delta('message.delta', 'Checking'))
    wait.add('b', delta('message.delta', 'Other'))
    wait.drawNow('a')
    expect(drawn).toEqual([['a', ['Checking']]])

    jest.advanceTimersByTime(STREAM_FLUSH_MS)
    expect(drawn).toEqual([
      ['a', ['Checking']],
      ['b', ['Other']]
    ])
  })

  it('forgets the pieces of a chat that closed', () => {
    const { drawn, wait } = setup()

    wait.add('a', delta('message.delta', 'gone'))
    wait.drop('a')
    jest.advanceTimersByTime(STREAM_FLUSH_MS)
    wait.drawNow('a')
    expect(drawn).toEqual([])
  })
})
