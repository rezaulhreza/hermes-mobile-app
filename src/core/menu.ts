/**
 * The items of a native pull-down menu, as the app writes them, and their
 * form for the menu module. Kept apart from the module so it has a test.
 */

export interface MenuItem {
  /** Given back to `onSelect`. Unique in one menu. */
  id: string
  title: string
  /** An SF Symbol name (iOS), for example `pin` or `trash`. */
  icon?: string
  subtitle?: string
  destructive?: boolean
  disabled?: boolean
  /** Shows a check mark: the current choice of a group. */
  checked?: boolean
  /** A submenu. */
  children?: MenuItem[]
  /** Shows the children in place, between separators, not as a submenu. */
  inline?: boolean
}

/** The shape that `@react-native-menu/menu` takes. */
export interface MenuModuleAction {
  id: string
  title: string
  subtitle?: string
  image?: string
  state?: 'on' | 'off'
  attributes?: { destructive?: boolean; disabled?: boolean }
  subactions?: MenuModuleAction[]
  displayInline?: boolean
}

export function toMenuActions(items: readonly MenuItem[]): MenuModuleAction[] {
  return items.map(item => {
    const action: MenuModuleAction = { id: item.id, title: item.title }

    if (item.subtitle) {
      action.subtitle = item.subtitle
    }

    if (item.icon) {
      action.image = item.icon
    }

    if (item.checked !== undefined) {
      action.state = item.checked ? 'on' : 'off'
    }

    if (item.destructive || item.disabled) {
      action.attributes = { destructive: item.destructive || undefined, disabled: item.disabled || undefined }
    }

    if (item.children?.length) {
      action.subactions = toMenuActions(item.children)
      action.displayInline = item.inline || undefined
    }

    return action
  })
}

/**
 * The items a person can choose, in order, with submenus opened out: for a
 * plain action sheet where the native menu is not in the build.
 */
export function leafItems(items: readonly MenuItem[]): MenuItem[] {
  return items.flatMap(item => (item.children?.length ? leafItems(item.children) : item.disabled ? [] : [item]))
}
