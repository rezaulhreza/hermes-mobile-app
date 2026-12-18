import { barHeight, dictationFaultLine, dictationParts, heardWords, pushLevel, withDictation } from '../dictation'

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

describe('dictationParts', () => {
  it('puts the typed text and the final words in the fixed part, the live words after them', () => {
    expect(dictationParts('Note:', { said: 'send the', partial: 'report now' })).toEqual({ fixed: 'Note: send the', live: ' report now' })
  })

  it('makes the whole field, the same text the field holds', () => {
    const heard = { said: 'first part', partial: 'second' }
    const parts = dictationParts('Typed', heard)

    expect(parts.fixed + parts.live).toBe(withDictation('Typed', heardWords(heard)))
  })

  it('has live words alone when nothing is final yet', () => {
    expect(dictationParts('', { said: '', partial: 'hello' })).toEqual({ fixed: '', live: 'hello' })
    expect(dictationParts('Hi', { said: '', partial: 'there' })).toEqual({ fixed: 'Hi', live: ' there' })
  })

  it('has no live part after a pause', () => {
    expect(dictationParts('', { said: 'all final', partial: '' })).toEqual({ fixed: 'all final', live: '' })
  })
})

describe('the waveform', () => {
  it('keeps the newest levels, newest last', () => {
    expect(pushLevel([0.1, 0.2, 0.3], 0.4, 3)).toEqual([0.2, 0.3, 0.4])
    expect(pushLevel([], 0.5, 3)).toEqual([0.5])
  })

  it('shows a dot for a quiet microphone and a bar for a voice', () => {
    expect(barHeight(0)).toBe(0)
    expect(barHeight(0.01)).toBe(0)
    expect(barHeight(0.05)).toBeGreaterThanOrEqual(0.15)
    expect(barHeight(0.2)).toBeGreaterThan(barHeight(0.05))
    expect(barHeight(1)).toBe(1)
  })
})
