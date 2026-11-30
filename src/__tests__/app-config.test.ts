/** The build settings that the app cannot start without. */
const base = require('../../app.json').expo
const configure = require('../../app.config.js')

type Plugin = string | [string, Record<string, any>]

const options = (plugins: Plugin[], name: string) => {
  const found = plugins.find(plugin => Array.isArray(plugin) && plugin[0] === name)

  return found ? (found as [string, Record<string, any>])[1] : undefined
}

describe('the app config', () => {
  // iOS 27 ends an app built with its SDK at launch when the app has no scene life cycle.
  it('turns on the scene life cycle on iOS', () => {
    const config = configure({ config: base })

    expect(options(config.plugins, 'expo-build-properties')?.ios?.enableSceneSupport).toBe(true)
  })
})
