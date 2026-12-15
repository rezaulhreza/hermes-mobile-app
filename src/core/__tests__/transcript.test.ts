import type { GatewayEvent } from '../gateway/gateway-events'
import {
  EMPTY_TRANSCRIPT,
  nextItemKey,
  reduceTranscript,
  transcriptFromHistory,
  withDelivery,
  withUserMessage
} from '../transcript'

const run = (events: unknown[], start = EMPTY_TRANSCRIPT) =>
  events.reduce<typeof EMPTY_TRANSCRIPT>((t, e) => reduceTranscript(t, e as GatewayEvent), start)

const delta = (text: string) => ({ type: 'message.delta', payload: { text } })
const shape = (t: typeof EMPTY_TRANSCRIPT) => t.items.map(i => (i.kind === 'tool' ? `tool:${i.name}:${i.state}` : i.kind === 'arrival' ? `arrival:${i.arrival.kind}` : i.kind === 'limit' ? `limit:${i.limit.message}` : `${i.kind}:${i.text}`))

describe('transcript', () => {
  it('joins streamed deltas into one assistant message and settles it on complete', () => {
    const t = run([delta('Hel'), delta('lo'), { type: 'message.complete', payload: { text: 'Hello', status: 'complete' } }], withUserMessage(EMPTY_TRANSCRIPT, 'hi'))

    expect(shape(t)).toEqual(['user:hi', 'assistant:Hello'])
    expect(t.running).toBe(false)
    expect(t.items[1]).toMatchObject({ streaming: false })
  })

  it('keeps tool rows between the text that came before and after them', () => {
    const t = run([
      delta('Checking.'),
      { type: 'tool.start', payload: { tool_id: 't1', name: 'terminal', preview: 'ls' } },
      { type: 'tool.complete', payload: { tool_id: 't1', name: 'terminal', duration_s: 0.4 } },
      delta('Done.')
    ])

    expect(shape(t)).toEqual(['assistant:Checking.', 'tool:terminal:done', 'assistant:Done.'])
    expect(t.items[1]).toMatchObject({ durationS: 0.4, detail: 'ls' })
    expect(t.running).toBe(true)
  })

  it('keeps thinking apart from the answer and closes it when the answer starts', () => {
    const t = run([
      { type: 'reasoning.delta', payload: { text: 'Let me ' } },
      { type: 'reasoning.delta', payload: { text: 'check.' } },
      delta('It is 4.')
    ])

    expect(shape(t)).toEqual(['thinking:Let me check.', 'assistant:It is 4.'])
    expect(t.items[0]).toMatchObject({ streaming: false })
  })

  it('shows the working line as status, never as a transcript row', () => {
    const t = run([{ type: 'thinking.delta', payload: { text: ' pondering... ' } }])

    expect(t.items).toHaveLength(0)
    expect(t.status).toBe('pondering...')
  })

  it('shows the final text of a turn that sent no deltas', () => {
    const t = run([{ type: 'message.complete', payload: { text: 'Cached answer', status: 'complete' } }])

    expect(shape(t)).toEqual(['assistant:Cached answer'])
  })

  it('does not repeat the final text after it was streamed', () => {
    const t = run([delta('Answer'), { type: 'message.complete', payload: { text: 'Answer', status: 'complete' } }])

    expect(t.items).toHaveLength(1)
  })

  it('marks an interrupted turn and stops a tool that was still running', () => {
    const t = run([
      { type: 'tool.start', payload: { tool_id: 't1', name: 'browser' } },
      { type: 'message.complete', payload: { status: 'interrupted' } }
    ])

    expect(shape(t)).toEqual(['tool:browser:done', 'notice:Stopped'])
    expect(t.running).toBe(false)
  })

  it('shows the failure reason of a failed turn', () => {
    const t = run([{ type: 'message.complete', payload: { status: 'error', error: 'Rate limited' } }])

    expect(t.items[0]).toMatchObject({ kind: 'notice', tone: 'error', text: 'Rate limited' })
  })

  it('holds the backend status line until the turn ends', () => {
    const working = run([{ type: 'status.update', payload: { kind: 'compress', text: 'Compressing context' } }])

    expect(working.status).toBe('Compressing context')
    expect(run([{ type: 'message.complete', payload: { status: 'complete' } }], working).status).toBeNull()
  })

  it('rebuilds stored history and skips empty rows', () => {
    const t = transcriptFromHistory(
      [
        { role: 'user', text: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'tool', name: 'terminal', tool_call_id: 'c1', context: 'ls' },
        { role: 'assistant', text: '' },
        { role: 'system', text: 'hidden' }
      ],
      true
    )

    expect(shape(t)).toEqual(['user:hi', 'assistant:hello', 'tool:terminal:done'])
    expect(t.running).toBe(true)
    expect(new Set(t.items.map(i => i.key)).size).toBe(3)
  })
  describe('a message sent during a turn', () => {
    const during = (delivery: 'queued' | 'steered' | 'redirected') => {
      const first = run([delta('Working')], withUserMessage(EMPTY_TRANSCRIPT, 'first'))
      const key = nextItemKey(first)

      return withDelivery(withUserMessage(first, 'second'), key, delivery)
    }

    it('labels the row with what the backend did', () => {
      expect(during('queued').items[2]).toMatchObject({ kind: 'user', text: 'second', delivery: 'queued' })
      expect(during('steered').items[2]).toMatchObject({ delivery: 'steered' })
    })

    // The backend empties its queue when the user stops the turn.
    it('marks a queued message as dropped when the turn is stopped', () => {
      const t = run([{ type: 'message.complete', payload: { status: 'interrupted' } }], during('queued'))

      expect(t.items[2]).toMatchObject({ text: 'second', delivery: 'dropped' })
    })

    it('clears the label of a steered or redirected message when the turn ends', () => {
      for (const delivery of ['steered', 'redirected'] as const) {
        for (const status of ['complete', 'interrupted']) {
          const t = run([{ type: 'message.complete', payload: { status } }], during(delivery))

          expect(t.items[2]).toMatchObject({ kind: 'user', text: 'second' })
          expect(t.items[2]).not.toHaveProperty('delivery')
        }
      }
    })

    it('keeps the label of a steered message while the turn runs', () => {
      expect(run([delta('On it')], during('steered')).items[2]).toMatchObject({ delivery: 'steered' })
    })

    it('moves a queued message below the rest of the turn when its own turn starts', () => {
      const t = run(
        [
          delta(' more'),
          { type: 'message.complete', payload: { status: 'complete' } },
          { type: 'message.start', payload: {} },
          delta('Answer two')
        ],
        during('queued')
      )

      expect(shape(t)).toEqual(['user:first', 'assistant:Working', 'assistant: more', 'user:second', 'assistant:Answer two'])
      expect(t.items[3]).not.toHaveProperty('delivery')
    })

    it('starts queued messages oldest first and keeps the others waiting', () => {
      const one = during('queued')
      const two = withDelivery(withUserMessage(one, 'third'), nextItemKey(one), 'queued')
      const t = run([{ type: 'message.complete', payload: { status: 'complete' } }, { type: 'message.start', payload: {} }], two)

      expect(t.items.filter(i => i.kind === 'user').map(i => [i.text, i.delivery])).toEqual([
        ['first', undefined],
        ['second', undefined],
        ['third', 'queued']
      ])
    })

    it('keeps a steered message where it was sent, with no label once the turn ends', () => {
      const t = run([delta('On it'), { type: 'message.complete', payload: { status: 'complete' } }], during('steered'))

      expect(shape(t)).toEqual(['user:first', 'assistant:Working', 'user:second', 'assistant:On it'])
      expect(t.items[2]).toMatchObject({ kind: 'user', text: 'second' })
      expect(t.items[2]).not.toHaveProperty('delivery')
    })
  })

  it('shows a stored message with files as the words and the file names', () => {
    const t = transcriptFromHistory([{ role: 'user', text: 'read this\n@file:/up/notes.md\n\n--- Attached Context ---\n\n📄 @file:/up/notes.md (3 tokens)\nabc' }])

    expect(t.items[0]).toMatchObject({ kind: 'user', text: 'read this', attached: [{ name: 'notes.md', kind: 'file', path: '/up/notes.md' }] })
  })

  it('labels a prompt that is still queued when the conversation opens, without adding it twice', () => {
    const stored = [{ role: 'user', text: 'first' }, { role: 'assistant', text: 'ok' }, { role: 'user', text: 'later' }]
    const t = transcriptFromHistory(stored as never, true, 'later')

    expect(t.items).toHaveLength(3)
    expect(t.items[2]).toMatchObject({ text: 'later', delivery: 'queued' })
    expect(transcriptFromHistory(stored.slice(0, 2) as never, true, 'later').items[2]).toMatchObject({ delivery: 'queued' })
  })

  it('restores canonical pending prompts when the chat opens again', () => {
    const stored = [{ role: 'user', text: 'first' }, { role: 'assistant', text: 'ok' }]
    const t = transcriptFromHistory(stored as never, true, null, ['later', 'last'])

    expect(t.items.slice(2)).toMatchObject([
      { kind: 'user', text: 'later', delivery: 'queued' },
      { kind: 'user', text: 'last', delivery: 'queued' }
    ])
  })

  it('shows the answer to a side question as command output', () => {
    const t = run([{ type: 'btw.complete', payload: { task_id: 'x', question: 'why?', text: 'Because.' } }])

    expect(t.items[0]).toMatchObject({ kind: 'output', command: '/btw why?', text: 'Because.' })
    expect(t.running).toBe(false)
  })
})

describe('a turn at the limit of a plan', () => {
  it('becomes a limit card, not an error line', () => {
    const t = run([
      { type: 'message.start', payload: {} },
      { type: 'message.complete', payload: { status: 'error', error: 'limit', error_surface: { layer: 'billing', code: 'usage_window', retryable: false, usage_limit: { gauge_id: 'day', scope: 'account', limit_name: 'today', message: 'Today is used up.' } } } }
    ])

    expect(shape(t)).toEqual(['limit:Today is used up.'])
  })

  it('stays an error line for any other failure', () => {
    const t = run([{ type: 'message.start', payload: {} }, { type: 'message.complete', payload: { status: 'error', error: 'Boom' } }])

    expect(shape(t)).toEqual(['notice:Boom'])
  })
})
