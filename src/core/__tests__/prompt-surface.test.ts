import { promptSurface } from '../prompt-surface'

describe('the surface of a prompt', () => {
  it('is absent for an ordinary chat', () => {
    expect(promptSurface()).toEqual({})
  })

  it('marks a Live voice call and carries its spoken context', () => {
    expect(promptSurface('recent words')).toEqual({ surface: 'voice-live', voice_context: 'recent words' })
  })
})
