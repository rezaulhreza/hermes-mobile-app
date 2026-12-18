/**
 * NativeMenu: a real iOS pull-down menu (UIMenu) on any trigger, through
 * `@react-native-menu/menu`. On Android it is the system popup menu.
 *
 *   <NativeMenu items={[{ id: 'pin', title: 'Pin', icon: 'pin' }, { id: 'delete', title: 'Delete', icon: 'trash', destructive: true }]}
 *               onSelect={id => ...}>
 *     <GlassButton icon="more-horizontal" label="More" />
 *   </NativeMenu>
 *
 * A tap on the trigger opens the menu (`onLongPress` opens it on a hold
 * instead). Items are `MenuItem` from `@/core/menu`: icons are SF Symbol
 * names; `children` makes a submenu, `inline` shows them in place. Do not
 * give the trigger its own `onPress`: the menu takes the tap.
 */

import { MenuView, type NativeActionEvent } from '@react-native-menu/menu'
import { memo, type ReactNode, useCallback, useMemo } from 'react'
import { type StyleProp, useColorScheme, type ViewStyle } from 'react-native'

import { type MenuItem, toMenuActions } from '@/core/menu'

export type { MenuItem } from '@/core/menu'

export interface NativeMenuProps {
  items: readonly MenuItem[]
  onSelect: (id: string) => void
  children: ReactNode
  /** A title over the items. */
  title?: string
  onLongPress?: boolean
  onOpen?: () => void
  onClose?: () => void
  style?: StyleProp<ViewStyle>
}

export const NativeMenu = memo(function NativeMenu({ items, onSelect, children, title, onLongPress, onOpen, onClose, style }: NativeMenuProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light'
  // The module hashes the actions on each render: give it the same array while the items are the same.
  const actions = useMemo(() => toMenuActions(items), [items])
  const onPressAction = useCallback(({ nativeEvent }: NativeActionEvent) => onSelect(nativeEvent.event), [onSelect])

  return (
    <MenuView
      actions={actions}
      onCloseMenu={onClose}
      onOpenMenu={onOpen}
      onPressAction={onPressAction}
      shouldOpenOnLongPress={onLongPress}
      style={style}
      themeVariant={scheme}
      title={title}
    >
      {children}
    </MenuView>
  )
})
