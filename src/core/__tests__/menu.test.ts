import { leafItems, type MenuItem, toMenuActions } from '../menu'

const items: MenuItem[] = [
  { id: 'pin', title: 'Pin', icon: 'pin' },
  {
    id: 'sort',
    title: 'Sort by',
    children: [
      { id: 'recent', title: 'Recent', checked: true },
      { id: 'name', title: 'Name', checked: false }
    ]
  },
  { id: 'view', title: 'View', inline: true, children: [{ id: 'compact', title: 'Compact', disabled: true }] },
  { id: 'delete', title: 'Delete', icon: 'trash', destructive: true }
]

describe('toMenuActions', () => {
  it('maps icons, checks, submenus and roles', () => {
    expect(toMenuActions(items)).toEqual([
      { id: 'pin', title: 'Pin', image: 'pin' },
      {
        id: 'sort',
        title: 'Sort by',
        subactions: [
          { id: 'recent', title: 'Recent', state: 'on' },
          { id: 'name', title: 'Name', state: 'off' }
        ]
      },
      { id: 'view', title: 'View', displayInline: true, subactions: [{ id: 'compact', title: 'Compact', attributes: { disabled: true } }] },
      { id: 'delete', title: 'Delete', image: 'trash', attributes: { destructive: true } }
    ])
  })
})

describe('leafItems', () => {
  it('opens submenus out and leaves disabled items out', () => {
    expect(leafItems(items).map(item => item.id)).toEqual(['pin', 'recent', 'name', 'delete'])
  })
})
