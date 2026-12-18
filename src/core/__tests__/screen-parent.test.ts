import { parentOf } from '../screen-parent'

describe('parentOf', () => {
  it('sends a screen of Settings back to Settings', () => {
    expect(parentOf('keys')).toBe('/settings')
    expect(parentOf('/host')).toBe('/settings')
  })

  it('sends a file back to its workspace, also with a query', () => {
    expect(parentOf('/file?path=/Users/me/a.txt')).toBe('/workspace')
  })

  it('sends a group chat back to the agents', () => {
    expect(parentOf('room')).toBe('/bots')
  })

  it('sends every other screen back to the Apps grid', () => {
    expect(parentOf('/vault')).toBe('/apps')
    expect(parentOf('/settings')).toBe('/apps')
    expect(parentOf('')).toBe('/apps')
  })
})
