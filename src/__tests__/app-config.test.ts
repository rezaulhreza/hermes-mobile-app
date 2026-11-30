/** The build settings that the app cannot start without. */
const base = require('../../app.json').expo
// eslint-disable-next-line @typescript-eslint/no-require-imports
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

  describe('updates over the air', () => {
    const id = '00000000-0000-0000-0000-000000000000'
    const before = process.env.HERMES_EAS_PROJECT_ID

    afterEach(() => {
      if (before === undefined) {
        delete process.env.HERMES_EAS_PROJECT_ID
      } else {
        process.env.HERMES_EAS_PROJECT_ID = before
      }
    })

    it('are off when the builder names no project', () => {
      delete process.env.HERMES_EAS_PROJECT_ID
      const config = configure({ config: base })

      expect(config.updates).toEqual({ enabled: false })
      expect(config.extra?.eas).toBeUndefined()
    })

    it('come from the project of the builder, for one native build only', () => {
      process.env.HERMES_EAS_PROJECT_ID = id
      const config = configure({ config: base })

      expect(config.updates.url).toBe(`https://u.expo.dev/${id}`)
      expect(config.updates.requestHeaders).toEqual({ 'expo-channel-name': 'production' })
      expect(config.runtimeVersion).toEqual({ policy: 'nativeVersion' })
      expect(config.extra.eas.projectId).toBe(id)
    })
  })
})
