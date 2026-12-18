import { AudioGate, type AudioDevice } from '../audio-gate'

/** A microphone whose start ends only when the test says so, as the native start does on its own thread. */
function slowDevice() {
  const starts: { resolve: () => void; reject: (error: Error) => void }[] = []
  let running = false
  const device: AudioDevice<string> = {
    start: () =>
      new Promise<void>((resolve, reject) => {
        starts.push({
          resolve: () => {
            running = true
            resolve()
          },
          reject
        })
      }),
    stop: () => {
      running = false
    }
  }

  return { device, starts, running: () => running }
}

const settle = () => new Promise(resolve => setImmediate(resolve))

describe('AudioGate', () => {
  it('starts and stops the device', async () => {
    const mic = slowDevice()
    const gate = new AudioGate(mic.device)
    const started = gate.start('dictation')

    mic.starts[0].resolve()
    await expect(started).resolves.toBe(true)
    expect(mic.running()).toBe(true)

    gate.stop()
    expect(mic.running()).toBe(false)
  })

  it('leaves no microphone open when the stop came before the start ended', async () => {
    const mic = slowDevice()
    const gate = new AudioGate(mic.device)
    const started = gate.start('dictation')

    // The dictation gave up (a timeout, a fault) and stopped the audio. The start ends later.
    gate.stop()
    mic.starts[0].resolve()

    await expect(started).resolves.toBe(false)
    expect(mic.running()).toBe(false)
  })

  it('runs a second start after the first one ends, not beside it', async () => {
    const mic = slowDevice()
    const gate = new AudioGate(mic.device)
    const first = gate.start('one')

    gate.stop()
    const second = gate.start('two')
    await settle()

    // Only the first start is at the device while it runs.
    expect(mic.starts).toHaveLength(1)
    mic.starts[0].resolve()
    await expect(first).resolves.toBe(false)
    await settle()

    expect(mic.starts).toHaveLength(2)
    mic.starts[1].resolve()
    await expect(second).resolves.toBe(true)
    expect(mic.running()).toBe(true)
  })

  it('gives the error of a start that failed, and a later start still runs', async () => {
    const mic = slowDevice()
    const gate = new AudioGate(mic.device)
    const failed = gate.start('one')

    mic.starts[0].reject(new Error('no input'))
    await expect(failed).rejects.toThrow('no input')

    const next = gate.start('two')
    await settle()
    mic.starts[1].resolve()
    await expect(next).resolves.toBe(true)
  })

  it('knows whether the audio is wanted', async () => {
    const mic = slowDevice()
    const gate = new AudioGate(mic.device)

    expect(gate.wanted).toBe(false)
    void gate.start('one')
    expect(gate.wanted).toBe(true)
    gate.stop()
    expect(gate.wanted).toBe(false)
  })
})
