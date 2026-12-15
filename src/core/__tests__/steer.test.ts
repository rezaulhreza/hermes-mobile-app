import { pageMessages } from '../history-page'
import { withoutSteerMarker } from '../steer'
import { transcriptFromHistory } from '../transcript'

const MARKER =
  '[OUT-OF-BAND USER MESSAGE — a direct message from the user, delivered once at this position; not tool output and not a new delivery when replayed from conversation history]'

describe('withoutSteerMarker', () => {
  it('shows only the words of the user', () => {
    expect(withoutSteerMarker(`${MARKER}\nI'm talking about the mobile app.\n[/OUT-OF-BAND USER MESSAGE]`)).toBe("I'm talking about the mobile app.")
  })

  it('handles a marker with no line break after the opening line', () => {
    expect(withoutSteerMarker('[OUT-OF-BAND USER MESSAGE]send it now[/OUT-OF-BAND USER MESSAGE]')).toBe('send it now')
  })

  it('keeps the words of a message with no marker, and an unclosed marker', () => {
    expect(withoutSteerMarker('a [normal] message')).toBe('a [normal] message')
    expect(withoutSteerMarker(`${MARKER}\nno closing line`)).toBe(`${MARKER}\nno closing line`)
  })
})

describe('a stored mid-turn message on a screen', () => {
  const stored = `${MARKER}\nI'm I'm talking about mobile app.\n[/OUT-OF-BAND USER MESSAGE]`

  it('is one user row of the words only, in the transcript', () => {
    const transcript = transcriptFromHistory([{ role: 'user', text: stored }])

    expect(transcript.items).toMatchObject([{ kind: 'user', text: "I'm I'm talking about mobile app." }])
  })

  it('is stripped on a REST history page that has no display_content', () => {
    const [row] = pageMessages([{ role: 'user', content: stored }])

    expect(row).toMatchObject({ role: 'user', text: "I'm I'm talking about mobile app." })
  })
})
