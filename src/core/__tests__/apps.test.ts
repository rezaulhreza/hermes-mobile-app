import { APPS, appById, MAX_PINS, pinnedApps, pinsFor, togglePin } from '../apps'

describe('APPS', () => {
  it('has one tile per id', () => {
    expect(new Set(APPS.map(app => app.id)).size).toBe(APPS.length)
  })

  it('finds a tile by id', () => {
    expect(appById('vault')?.title).toBe('Vault')
    expect(appById('nothing')).toBeUndefined()
  })
})

describe('pinnedApps', () => {
  it('keeps the order, drops unknown and repeated ids, and stops at the limit', () => {
    expect(pinnedApps(['vault', 'gone', 'vault', 'ops', 'kanban']).map(app => app.id)).toEqual(['vault', 'ops'].slice(0, MAX_PINS))
  })
})

describe('togglePin', () => {
  it('pins a tile', () => {
    expect(togglePin([], 'vault')).toEqual({ pins: ['vault'], result: 'pinned' })
  })

  it('unpins a pinned tile', () => {
    expect(togglePin(['vault', 'ops'], 'vault')).toEqual({ pins: ['ops'], result: 'unpinned' })
  })

  it('changes nothing on a full bar', () => {
    expect(togglePin(['vault', 'ops'], 'kanban')).toEqual({ pins: ['vault', 'ops'], result: 'full' })
  })

  it('cleans unknown ids as it saves', () => {
    expect(togglePin(['gone'], 'ops')).toEqual({ pins: ['ops'], result: 'pinned' })
  })
})

describe('pinsFor', () => {
  it('pins nothing for a fresh workspace', () => {
    expect(pinnedApps(pinsFor({}, 'fresh'))).toEqual([])
    expect(pinnedApps(pinsFor(undefined, 'fresh'))).toEqual([])
  })

  it('does not take the pins of another workspace', () => {
    expect(pinsFor({ other: ['vault'] }, 'fresh')).toEqual([])
    expect(pinsFor({ fresh: ['vault'] }, 'fresh')).toEqual(['vault'])
  })
})

describe('Settings', () => {
  it('is not a tile: the gear button of Apps opens it', () => {
    expect(appById('settings')).toBeUndefined()
  })
})
