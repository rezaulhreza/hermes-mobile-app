// @react-native-menu/menu gives a subtitle to a menu action but not to a submenu. The view options of the
// Agents list show the current choice under "Group by", "Sort by" and the others, as the design has it, so a
// submenu needs its subtitle too. UIMenu has had `subtitle` since iOS 15.
//
// Delete this script when the package sets the subtitle of a submenu itself.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const file = 'node_modules/@react-native-menu/menu/ios/Shared/RCTMenuItem.swift'
const MARK = 'HERMES_SUBMENU_SUBTITLE'
const anchor = `                menu = UIMenu(title: title, image: image, children: subMenuActions)
            }
`

if (existsSync(file)) {
  const source = readFileSync(file, 'utf8')

  if (!source.includes(MARK)) {
    if (!source.includes(anchor)) {
      throw new Error(`patch-menu-subtitle: ${file} no longer has the expected shape. Check whether the patch is still needed.`)
    }

    writeFileSync(
      file,
      source.replace(
        anchor,
        `${anchor}            // ${MARK}: the subtitle of a submenu, from scripts/patch-menu-subtitle.mjs.
            if #available(iOS 15.0, *), let subtitle = subtitle {
                menu.subtitle = subtitle
            }
`
      )
    )
    console.log('patch-menu-subtitle: a submenu shows its subtitle')
  }
}
