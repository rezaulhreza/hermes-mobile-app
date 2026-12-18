import { dictationFaultLine, withDictation } from '../dictation'

describe('withDictation', () => {
  it('is the words alone in an empty field', () => {
    expect(withDictation('', 'hello there')).toBe('hello there')
    expect(withDictation('  ', ' hello ')).toBe('hello')
  })

  it('keeps what the user typed before the words', () => {
    expect(withDictation('Fix the build', 'and run the tests')).toBe('Fix the build and run the tests')
    expect(withDictation('Fix the build ', 'and run')).toBe('Fix the build and run')
  })

  it('starts the words on a new line after a typed line break', () => {
    expect(withDictation('First point\n', 'second point')).toBe('First point\nsecond point')
  })

  it('leaves the field as it was while no words came', () => {
    expect(withDictation('Fix the build ', '')).toBe('Fix the build ')
    expect(withDictation('', '   ')).toBe('')
  })

  it('replaces the live words with the final words: the field is built again from what was typed', () => {
    const typed = 'Note:'

    expect(withDictation(typed, 'send the')).toBe('Note: send the')
    expect(withDictation(typed, 'Send the report.')).toBe('Note: Send the report.')
  })
})

describe('dictationFaultLine', () => {
  it('says why in one line', () => {
    expect(dictationFaultLine('The microphone did not open. Try again.')).toBe('Dictation stopped: The microphone did not open. Try again.')
  })

  it('does not say "Dictation stopped" twice', () => {
    expect(dictationFaultLine('Dictation stopped: the microphone gave no sound')).toBe('Dictation stopped: the microphone gave no sound.')
  })

  it('puts a long fault on one line, cut at a word', () => {
    const line = dictationFaultLine(`Network request failed ${'because the host did not answer '.repeat(6)}`)

    expect(line.length).toBeLessThanOrEqual('Dictation stopped: '.length + 91)
    expect(line.endsWith('…')).toBe(true)
    expect(line).not.toContain('\n')
  })

  it('keeps a name at the start of the reason', () => {
    expect(dictationFaultLine('Hermes has no access to the microphone.')).toBe('Dictation stopped: Hermes has no access to the microphone.')
  })

  it('has a line for a fault with no words', () => {
    expect(dictationFaultLine('')).toBe('Dictation stopped.')
  })
})
