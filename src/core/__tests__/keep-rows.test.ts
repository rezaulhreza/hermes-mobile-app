import { keepRows } from '../keep-rows'
import { EMPTY_TRANSCRIPT, type Transcript, type TranscriptItem } from '../transcript'

const user = (key: string, text: string): TranscriptItem => ({ kind: 'user', key, text })
const answer = (key: string, text: string, streaming = false): TranscriptItem => ({ kind: 'assistant', key, text, streaming })
const tool = (key: string, toolId: string, output = 'ok'): TranscriptItem => ({ kind: 'tool', key, toolId, name: 'terminal', detail: '', state: 'done', output })
const of = (items: TranscriptItem[], running = false, nextKey = items.length): Transcript => ({ ...EMPTY_TRANSCRIPT, items, running, nextKey })

describe('keepRows', () => {
  it('keeps the keys and the rows themselves when the host sends the same rows again', () => {
    const before = of([user('o0.i0', 'Hi'), answer('o0.i1', 'Hello'), user('i0', 'Run it'), tool('i1', 'c1'), answer('i2', 'Done')])
    const again = of([user('i0', 'Hi'), answer('i1', 'Hello'), user('i2', 'Run it'), tool('i3', 'c1'), answer('i4', 'Done')])
    const kept = keepRows(before, again)

    expect(kept.items.map(item => item.key)).toEqual(['o0.i0', 'o0.i1', 'i0', 'i1', 'i2'])
    kept.items.forEach((item, index) => expect(item).toBe(before.items[index]))
  })

  it('keeps the key of a row whose content changed and takes the new content', () => {
    const before = of([user('i0', 'Run it'), tool('i1', 'c1', 'running…')])
    const kept = keepRows(before, of([user('i0', 'Run it'), tool('i1', 'c1', 'all passed')]))

    expect(kept.items[1]).toMatchObject({ key: 'i1', output: 'all passed' })
    expect(kept.items[0]).toBe(before.items[0])
  })

  it('gives a new row a key no kept row has', () => {
    const before = of([user('i0', 'Run it'), answer('i1', 'Done')], false, 2)
    const kept = keepRows(before, of([user('i0', 'Run it'), answer('i1', 'Done'), user('i2', 'And again')]))
    const keys = kept.items.map(item => item.key)

    expect(new Set(keys).size).toBe(keys.length)
    expect(kept.items[2]).toMatchObject({ kind: 'user', text: 'And again' })
    expect(kept.nextKey).toBeGreaterThan(Number(keys[2]?.slice(1)))
  })

  it('matches an answer the host finished with the part that streamed', () => {
    const before = of([user('i0', 'Write'), answer('i1', 'The first part', true)], true)
    const kept = keepRows(before, of([user('i0', 'Write'), answer('i1', 'The first part and the rest')]))

    expect(kept.items[1]).toMatchObject({ key: 'i1', text: 'The first part and the rest', streaming: false })
  })

  it('keeps the streaming tail the host does not have yet while the turn runs', () => {
    const before = of([user('i0', 'Write'), answer('i1', 'Half of it', true)], true)
    const kept = keepRows(before, of([user('i0', 'Write')], true))

    expect(kept.items.map(item => item.key)).toEqual(['i0', 'i1'])
    expect(kept.items[1]).toBe(before.items[1])
  })

  it('drops the old streaming tail when the turn has ended', () => {
    const before = of([user('i0', 'Write'), answer('i1', 'Half of it', true)], true)
    const kept = keepRows(before, of([user('i0', 'Write'), answer('i1', 'Something else')]))

    expect(kept.items).toHaveLength(2)
    expect(kept.items[1]).toMatchObject({ text: 'Something else' })
  })

  it('keeps the older rows above the newest page of the host', () => {
    const before = of([user('o9.i0', 'Old question'), answer('o9.i1', 'Old answer'), user('i0', 'New question'), answer('i1', 'New answer')])
    const kept = keepRows(before, of([user('i0', 'New question'), answer('i1', 'New answer'), user('i2', 'Later')]))

    expect(kept.items.map(item => item.key)).toEqual(['o9.i0', 'o9.i1', 'i0', 'i1', expect.stringMatching(/^i\d+$/)])
  })

  it('finds the newest page far down a long list of older rows', () => {
    const older = Array.from({ length: 120 }, (_, n) => user(`o1.i${n}`, `Old ${n}`))
    const before = of([...older, user('i0', 'New question'), answer('i1', 'New answer')])
    const kept = keepRows(before, of([user('i0', 'New question'), answer('i1', 'New answer')]))

    expect(kept.items).toHaveLength(122)
    expect(kept.items.slice(-2).map(item => item.key)).toEqual(['i0', 'i1'])
  })

  it('takes the running state and status of the new transcript', () => {
    const kept = keepRows(of([user('i0', 'Hi')], true), { ...of([user('i0', 'Hi')]), status: 'Thinking' })

    expect(kept.running).toBe(false)
    expect(kept.status).toBe('Thinking')
  })
})
