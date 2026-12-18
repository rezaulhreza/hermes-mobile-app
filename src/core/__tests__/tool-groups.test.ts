import { groupToolCalls, sameRow, type ToolCall, type ToolGroup, toolSummary } from '../tool-groups'
import { EMPTY_TRANSCRIPT, reduceTranscript, transcriptFromHistory, type TranscriptItem } from '../transcript'
import type { GatewayEvent } from '../gateway/gateway-events'

let next = 0

function call(name: string, more: Partial<ToolCall> = {}): ToolCall {
  next += 1

  return { kind: 'tool', key: `k${next}`, toolId: `t${next}`, name, detail: '', state: 'done', ...more }
}

const text = (words: string): TranscriptItem => ({ kind: 'assistant', key: `a${words}`, text: words, streaming: false })

describe('toolSummary', () => {
  it('counts each kind once, in the order it first ran', () => {
    const calls = [call('read_file'), call('terminal'), call('read_file'), call('execute_code'), call('read_file')]

    expect(toolSummary(calls)).toBe('Read 3 files, ran 2 commands')
  })

  it('says one call in words', () => {
    expect(toolSummary([call('terminal')])).toBe('Ran a command')
    expect(toolSummary([call('patch'), call('write_file')])).toBe('Edited 2 files')
  })

  it('names a browser step and a tool it does not know', () => {
    expect(toolSummary([call('browser_navigate'), call('browser_click'), call('mcp_github_list')])).toBe('Took 2 browser steps, used a tool')
  })
})

describe('groupToolCalls', () => {
  it('folds calls in a row into one group, keyed by the first call', () => {
    const calls = [call('terminal'), call('terminal'), call('terminal')]
    const rows = groupToolCalls([...calls, text('done')])

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ kind: 'tools', key: calls[0].key, summary: 'Ran 3 commands', live: null, failed: 0 })
    expect((rows[0] as ToolGroup).calls).toEqual(calls)
  })

  it('ends a group at assistant text', () => {
    const rows = groupToolCalls([call('terminal'), call('terminal'), text('half way'), call('read_file'), call('read_file')])

    expect(rows.map(row => row.kind)).toEqual(['tools', 'assistant', 'tools'])
  })

  it('keeps a group at the top of the chat when an older page of calls comes', () => {
    const shown = [call('terminal', { key: 'i0' }), call('terminal', { key: 'i1' }), text('done')]
    const older = [call('read_file', { key: 'o40.i7' }), call('read_file', { key: 'o40.i8' })]
    const before = groupToolCalls(shown)
    const after = groupToolCalls([...older, ...shown])

    expect(after.map(row => row.key)).toEqual(['o40.i7', ...before.map(row => row.key)])
    expect(sameRow(after[1], before[0])).toBe(true)
  })

  it('keeps a single call as its own row', () => {
    const one = call('terminal')

    expect(groupToolCalls([text('a'), one, text('b')])[1]).toBe(one)
  })

  it('shows the newest running call and counts the failures', () => {
    const live = call('terminal', { state: 'running', detail: 'npm test' })
    const rows = groupToolCalls([call('terminal', { failed: true }), call('read_file'), live])

    expect(rows[0]).toMatchObject({ live, failed: 1 })
  })

  it('keeps the key while a live group grows', () => {
    const start = (id: string): GatewayEvent => ({ type: 'tool.start', payload: { tool_id: id, name: 'terminal' } }) as GatewayEvent
    let transcript = reduceTranscript(EMPTY_TRANSCRIPT, start('a'))

    transcript = reduceTranscript(transcript, start('b'))
    const before = groupToolCalls(transcript.items)[0]

    transcript = reduceTranscript(transcript, start('c'))
    const after = groupToolCalls(transcript.items)[0] as ToolGroup

    expect(after.key).toBe(before.key)
    expect(after.calls).toHaveLength(3)
    expect(after.live?.toolId).toBe('c')
  })

  it('groups calls from the stored history and marks a failed one', () => {
    const transcript = transcriptFromHistory([
      { role: 'user', text: 'check it' },
      { role: 'tool', name: 'terminal', tool_call_id: 'x', content: '{"output":"","exit_code":2}' },
      { role: 'tool', name: 'read_file', tool_call_id: 'y', content: '{"content":"hi"}' },
      { role: 'assistant', text: 'One command failed.' }
    ])
    const rows = groupToolCalls(transcript.items)

    expect(rows.map(row => row.kind)).toEqual(['user', 'tools', 'assistant'])
    expect(rows[1]).toMatchObject({ summary: 'Ran a command, read a file', failed: 1 })
  })
})

describe('sameRow', () => {
  it('sees a group made again from the same calls as the same row', () => {
    const calls = [call('terminal'), call('read_file')]
    const [first] = groupToolCalls(calls)
    const [again] = groupToolCalls([...calls])

    expect(first).not.toBe(again)
    expect(sameRow(first, again)).toBe(true)
  })

  it('sees a change when a call joins or changes', () => {
    const calls = [call('terminal'), call('read_file')]
    const [first] = groupToolCalls(calls)

    expect(sameRow(first, groupToolCalls([...calls, call('patch')])[0])).toBe(false)
    expect(sameRow(first, groupToolCalls([calls[0], { ...calls[1], state: 'running' }])[0])).toBe(false)
  })

  it('compares other rows by reference', () => {
    const row = text('a')

    expect(sameRow(row, row)).toBe(true)
    expect(sameRow(row, { ...row })).toBe(false)
  })
})
