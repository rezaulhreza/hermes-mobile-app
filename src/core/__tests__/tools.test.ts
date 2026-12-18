import { progressWords, diffLines, finalAnswerKeys, hasToolDetail, storedToolOutput, storedToolResult, toolDetail, toolInput, toolFailed, toolOutput } from '../tools'

describe('toolInput', () => {
  it('shows one text argument as it is', () => {
    expect(toolInput({ command: 'ls -la' })).toBe('ls -la')
  })

  it('names each argument when there are several', () => {
    expect(toolInput({ path: 'a.ts', limit: 20, empty: '', patch: 'x\ny' })).toBe('path: a.ts\nlimit: 20\npatch:\nx\ny')
  })

  it('falls back to the text the backend gave', () => {
    expect(toolInput(null, ' ls ')).toBe('ls')
    expect(toolInput({}, null)).toBeUndefined()
  })

  it('shows no input for a call with no arguments', () => {
    expect(toolInput({}, '{}')).toBeUndefined()
    expect(toolInput(undefined, ' {} ')).toBeUndefined()
  })
})

describe('toolOutput', () => {
  it('prefers the text, then the result', () => {
    expect(toolOutput(' done ', { a: 1 })).toBe('done')
    expect(toolOutput(null, { a: 1 })).toBe('{\n  "a": 1\n}')
    expect(toolOutput('', null)).toBeUndefined()
  })

  it('shows no output for an empty result', () => {
    expect(toolOutput('{}')).toBeUndefined()
    expect(toolOutput(null, {})).toBeUndefined()
    expect(toolOutput(null, [])).toBeUndefined()
    expect(storedToolOutput('{}')).toBeUndefined()
  })

  it('cuts a very long output and says how much is left', () => {
    expect(toolOutput('x'.repeat(20_050))).toMatch(/… \(50 more characters\)$/)
  })
})

describe('storedToolOutput', () => {
  it('shows the output, and the failure only when there is one', () => {
    expect(storedToolOutput('{"output": "76 3454 a.yml\\n", "exit_code": 0, "error": null}')).toBe('76 3454 a.yml')
    expect(storedToolOutput('{"output": "", "exit_code": 2, "error": "no such file"}')).toBe('exit code 2\nno such file')
  })

  it('shows anything else as it is', () => {
    expect(storedToolOutput('plain text')).toBe('plain text')
    expect(storedToolOutput('{"matches": 3}')).toBe('{\n  "matches": 3\n}')
    expect(storedToolOutput(null)).toBeUndefined()
  })
})

describe('toolDetail', () => {
  it('keeps only what has text', () => {
    expect(toolDetail({ input: 'ls', output: ' ', diff: undefined })).toEqual({ input: 'ls' })
    expect(hasToolDetail({})).toBe(false)
    expect(hasToolDetail({ diff: '@@' })).toBe(true)
  })
})

describe('diffLines', () => {
  it('says what each line is', () => {
    expect(diffLines('--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n same\n').map(line => line.kind)).toEqual([
      'file',
      'file',
      'hunk',
      'remove',
      'add',
      'context'
    ])
  })
})

describe('finalAnswerKeys', () => {
  const items = [
    { kind: 'user', key: 'u1' },
    { kind: 'assistant', key: 'a1' },
    { kind: 'tool', key: 't1' },
    { kind: 'assistant', key: 'a2' },
    { kind: 'notice', key: 'n1' },
    { kind: 'user', key: 'u2' },
    { kind: 'assistant', key: 'a3' }
  ]

  it('marks the answer that ends each turn', () => {
    expect([...finalAnswerKeys(items, false)]).toEqual(['a2', 'a3'])
  })

  it('leaves the last row alone while the turn runs or the text streams', () => {
    expect([...finalAnswerKeys(items, true)]).toEqual(['a2'])
    expect([...finalAnswerKeys([{ kind: 'assistant', key: 'a', streaming: true }], false)]).toEqual([])
  })

  it('reads a long chat in one pass', () => {
    const long = Array.from({ length: 40_000 }, (_, index) => ({ kind: index % 2 ? 'assistant' : 'user', key: `k${index}` }))
    const start = performance.now()

    expect(finalAnswerKeys(long, false).size).toBe(20_000)
    // One pass is a few milliseconds; a pass for each row was seconds.
    expect(performance.now() - start).toBeLessThan(60)
  })
})

describe('toolPicture', () => {
  const { toolPicture } = jest.requireActual('../tools') as typeof import('../tools')

  it('reads the path from the result of a live tool', () => {
    expect(toolPicture({ screenshot_path: '/Users/me/.hermes/cache/images/computer_use_1.png' })).toBe('/Users/me/.hermes/cache/images/computer_use_1.png')
  })

  it('reads the path from a stored result, also a Windows path', () => {
    expect(toolPicture(null, '{"ok": true, "screenshot_path": "C:\\\\Users\\\\me\\\\shot 1.png"}')).toBe('C:\\Users\\me\\shot 1.png')
  })

  it('reads the path from the summary', () => {
    expect(toolPicture(undefined, 'captured; shareable screenshot saved to /tmp/a.png')).toBe('/tmp/a.png')
  })

  it('finds no picture in a normal result', () => {
    expect(toolPicture({ output: 'done' }, 'done')).toBeUndefined()
  })
})

describe('the progress of a long tool call', () => {
  it('says how far it is', () => {
    expect(progressWords({ progress: 42, percent: 42.4, message: ' Indexing  files ' })).toBe('42% · Indexing files')
    expect(progressWords({ progress: 3, total: 10 })).toBe('3 of 10')
    expect(progressWords({ progress: 3, message: 'Working' })).toBe('Working')
    expect(progressWords({ percent: 140 })).toBe('100%')
    expect(progressWords(null)).toBe('')
  })
})

describe('a tool result with nothing in it', () => {
  it('counts an empty output field as no output', () => {
    expect(storedToolOutput('{"output": "", "exit_code": 0, "error": null}')).toBeUndefined()
    expect(storedToolOutput({ output: '  ', exit_code: 0, error: null })).toBeUndefined()
  })

  it('keeps the failure of an empty output', () => {
    expect(storedToolOutput('{"output": "", "exit_code": 1, "error": null}')).toBe('exit code 1')
  })
})


describe('toolFailed', () => {
  it('sees a failure in an exit code, an error or success: false', () => {
    expect(toolFailed('{"output":"","exit_code":1}')).toBe(true)
    expect(toolFailed({ error: 'No such file' })).toBe(true)
    expect(toolFailed({ success: false })).toBe(true)
  })

  it('sees no failure in a good result or in plain text', () => {
    expect(toolFailed('{"output":"ok","exit_code":0,"error":null}')).toBe(false)
    expect(toolFailed({ error: '  ' })).toBe(false)
    expect(toolFailed('error: this is only text')).toBe(false)
    expect(toolFailed(null)).toBe(false)
    expect(toolFailed([1])).toBe(false)
  })
})

describe('storedToolResult', () => {
  it('gives the output and the failure from one read of the stored text', () => {
    expect(storedToolResult('{"output":"FAIL a.test.ts  \\n\\n","exit_code":1,"error":null}')).toEqual({ output: 'FAIL a.test.ts\nexit code 1', failed: true })
    expect(storedToolResult('{"output":"ok","exit_code":0}')).toEqual({ output: 'ok', failed: false })
    expect(storedToolResult('plain words')).toEqual({ output: 'plain words', failed: false })
  })

  it('reads the JSON once', () => {
    const parse = jest.spyOn(JSON, 'parse')

    storedToolResult('{"output":"ok","exit_code":2}')
    expect(parse).toHaveBeenCalledTimes(1)
    parse.mockRestore()
  })
})
