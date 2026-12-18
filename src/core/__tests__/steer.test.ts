import { pageMessages } from '../history-page'
import { withoutSteerMarker } from '../steer'
import { transcriptFromHistory, withUserMessage, EMPTY_TRANSCRIPT } from '../transcript'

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

  it('is one row of the words only when a chat opens again while the message still waits on the host', () => {
    const transcript = transcriptFromHistory([{ role: 'user', text: stored }], true, null, [stored])

    expect(transcript.items).toEqual([{ kind: 'user', key: 'i0', text: "I'm I'm talking about mobile app.", delivery: 'queued' }])
  })

  it('shows the words only when the waiting message is not in the stored rows yet', () => {
    const transcript = transcriptFromHistory([], true, stored)

    expect(transcript.items).toMatchObject([{ kind: 'user', text: "I'm I'm talking about mobile app.", delivery: 'queued' }])
  })

  it('shows the words only on a row added to an open chat', () => {
    expect(withUserMessage(EMPTY_TRANSCRIPT, stored).items).toMatchObject([{ kind: 'user', text: "I'm I'm talking about mobile app." }])
  })
})
