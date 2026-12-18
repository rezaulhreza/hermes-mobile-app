/**
 * Where the back button of a screen goes when the stack has nothing under it:
 * a notification or a link opened the screen straight away. Each screen of
 * Apps has a parent, so back never strands a person on a screen.
 */

/** The screens under Settings and Workspace, and the group chats under Agents. Every other screen of Apps has the grid as its parent. */
const PARENTS: Readonly<Record<string, string>> = {
  keys: '/settings',
  capabilities: '/settings',
  host: '/settings',
  'sign-in': '/settings',
  file: '/workspace',
  terminal: '/workspace',
  room: '/bots'
}

/** The parent of a screen, by its route name (`file`, `/file`, `/file?path=x`). The Apps grid when the screen has no other. */
export function parentOf(route: string): string {
  const name = route.replace(/^\//, '').split(/[?#]/)[0] ?? ''

  return PARENTS[name] ?? '/apps'
}
