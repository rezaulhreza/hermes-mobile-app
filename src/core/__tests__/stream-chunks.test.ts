import { STREAM_CHUNK_CHARS, streamChunks } from '../stream-chunks'

const paragraph = (n: number) => `Paragraph ${n} ${'word '.repeat(60).trim()}.`
const long = (count: number) => Array.from({ length: count }, (_, n) => paragraph(n)).join('\n\n')

describe('streamChunks', () => {
  it('keeps a short answer whole', () => {
    expect(streamChunks('Hello **there**')).toEqual(['Hello **there**'])
    expect(streamChunks('')).toEqual([''])
  })

  it('joins back to the same text', () => {
    const text = long(40)

    expect(streamChunks(text).join('')).toBe(text)
  })

  it('cuts a long answer into pieces of about the chunk size', () => {
    const chunks = streamChunks(long(40))

    expect(chunks.length).toBeGreaterThan(3)
    chunks.slice(0, -1).forEach(chunk => expect(chunk.length).toBeGreaterThanOrEqual(STREAM_CHUNK_CHARS))
  })

  it('never changes a finished piece when more text arrives', () => {
    const text = long(40)
    let before = streamChunks('')

    for (let end = 1; end <= text.length; end += 97) {
      const now = streamChunks(text.slice(0, end))

      before.slice(0, -1).forEach((chunk, index) => expect(now[index]).toBe(chunk))
      before = now
    }
  })

  it('does not cut inside a code fence', () => {
    const code = ['```ts', ...Array.from({ length: 80 }, (_, n) => `const value${n} = load(${n})`), '', 'still code', '```'].join('\n')
    const text = `${long(4)}\n\n${code}\n\n${long(4)}`
    const chunks = streamChunks(text)
    const holder = chunks.find(chunk => chunk.includes('```ts'))

    expect(holder).toContain('still code')
    expect(holder?.match(/```/g)).toHaveLength(2)
  })

  it('does not cut inside a block of math', () => {
    const math = ['$$', ...Array.from({ length: 60 }, (_, n) => `x_{${n}} = ${n} \\\\`), '', 'y = 1 $$'].join('\n')
    const chunks = streamChunks(`${long(4)}\n\n${math}\n\n${long(4)}`)
    const holder = chunks.find(chunk => chunk.includes('x_{0}'))

    expect(holder).toContain('y = 1 $$')
  })

  it('does not cut at a blank last line that may still change', () => {
    const text = `${long(6)}\n\n`

    expect(streamChunks(text).at(-1)?.endsWith('\n\n')).toBe(true)
  })
})
